import { getDatabase } from "@app/db";
import {
  calculateVerificationQuote,
  splitVerificationQuote,
  VerificationCategorySchema,
} from "@app/domain";
import { getEnv } from "@app/shared";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { app } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";
import { razorpay } from "../runtime.js";

async function setting(key: string): Promise<string | null> {
  return (await getDatabase().appSetting.findUnique({ where: { key } }))?.valueText ?? null;
}

app.http("verification-offerings", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "verifications/offerings",
  handler: async (request) => {
    try {
      await requireSession(request);
      const offerings = await getDatabase().verifierOffering.findMany({
        where: { active: true, verifier: { approvalStatus: "approved" } },
        include: {
          verifier: {
            select: {
              id: true,
              organizationName: true,
              supportedLocationsText: true,
              supportedCategoriesText: true,
            },
          },
        },
        orderBy: [{ currency: "asc" }, { unitPriceMinor: "asc" }, { displayName: "asc" }],
        take: 100,
      });
      return success(offerings);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("verification-me", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "verifications/me",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      const database = getDatabase();
      const [candidate, verifier, requested] = await Promise.all([
        database.candidateProfile.findUnique({ where: { identityId: session.identityId } }),
        database.verifierProfile.findUnique({ where: { identityId: session.identityId } }),
        database.verificationTicket.findMany({
          where: { requesterIdentityId: session.identityId },
          include: {
            verifier: { select: { organizationName: true } },
            candidates: {
              select: {
                id: true,
                candidateId: true,
                consentStatus: true,
                verificationStatus: true,
                financialStatus: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
      ]);

      const candidateItems = candidate
        ? await database.verificationTicketCandidate.findMany({
            where: { candidateId: candidate.id },
            include: {
              ticket: {
                include: { verifier: { select: { organizationName: true } } },
              },
            },
            orderBy: { ticket: { createdAt: "desc" } },
            take: 100,
          })
        : [];

      const verifierItems = verifier
        ? await database.verificationTicketCandidate.findMany({
            where: { ticket: { verifierId: verifier.id } },
            include: {
              candidate: { include: { identity: { select: { displayName: true } } } },
              ticket: true,
            },
            orderBy: { ticket: { createdAt: "desc" } },
            take: 100,
          })
        : [];

      return success({
        persona: session.persona,
        requested,
        candidateItems,
        verifierItems,
      });
    } catch (error) {
      return toError(error);
    }
  },
});

const Create = z.object({
  offeringId: z.string().min(1),
  candidateIds: z
    .array(z.string().min(1))
    .min(1)
    .max(100)
    .superRefine((ids, ctx) => {
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({ code: "custom", message: "Candidate IDs must be unique" });
    }),
  categories: z.array(VerificationCategorySchema).min(1),
  deadlineAt: z.coerce.date().optional(),
});

app.http("verification-ticket-create", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "verifications/tickets",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      if (session.persona !== "recruiter") throw new Error("forbidden");
      const input = await parseBody(request, Create);
      const database = getDatabase();
      const recruiter = await database.recruiterProfile.findUniqueOrThrow({
        where: { identityId: session.identityId },
      });
      if (recruiter.approvalStatus !== "approved") throw new Error("recruiter_not_approved");
      const offering = await database.verifierOffering.findUniqueOrThrow({
        where: { id: input.offeringId },
        include: { verifier: true },
      });
      if (!offering.active || offering.verifier.approvalStatus !== "approved")
        throw new Error("verifier_offering_unavailable");
      const candidateCount = await database.candidateProfile.count({
        where: { id: { in: input.candidateIds } },
      });
      if (candidateCount !== input.candidateIds.length) throw new Error("candidate_not_found");

      const now = new Date();
      const activeWindow = {
        enabled: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }],
      };
      const [specificPolicy, globalPolicy, quoteTtlRaw, requesterDeadlineRaw, defaultDeadlineRaw] =
        await Promise.all([
          database.verificationCommissionPolicy.findFirst({
            where: { ...activeWindow, currency: offering.currency },
            orderBy: { effectiveFrom: "desc" },
          }),
          database.verificationCommissionPolicy.findFirst({
            where: { ...activeWindow, currency: null },
            orderBy: { effectiveFrom: "desc" },
          }),
          setting("verification.quoteTtlMinutes"),
          setting("verification.requesterCanSetDeadline"),
          setting("verification.defaultDeadlineHours"),
        ]);
      // Currency-specific policy always wins over the inherited global policy even if
      // the global policy was created more recently. Quotes snapshot the chosen result.
      const policy = specificPolicy ?? globalPolicy;
      const quote = calculateVerificationQuote({
        unitPriceMinor: offering.unitPriceMinor,
        quantity: input.candidateIds.length,
        currency: offering.currency,
        commission: {
          percentageBps: policy?.percentageBps ?? 0,
          fixedMinor: policy?.fixedMinor ?? 0,
          minimumMinor: policy?.minimumMinor ?? null,
          maximumMinor: policy?.maximumMinor ?? null,
        },
      });
      const itemBreakdowns = splitVerificationQuote(quote);
      const quoteTtlMinutes = Math.min(Math.max(Number(quoteTtlRaw || 30) || 30, 5), 1440);
      const quoteExpiresAt = new Date(Date.now() + quoteTtlMinutes * 60_000);
      const requesterCanSetDeadline = requesterDeadlineRaw === "true";
      if (input.deadlineAt && !requesterCanSetDeadline)
        throw new Error("requester_deadline_not_allowed");
      if (input.deadlineAt && input.deadlineAt <= now)
        throw new Error("verification_deadline_must_be_future");
      const configuredDefaultHours = defaultDeadlineRaw ? Number(defaultDeadlineRaw) : null;
      const defaultHours =
        offering.slaHours ??
        (configuredDefaultHours && Number.isFinite(configuredDefaultHours)
          ? configuredDefaultHours
          : null);
      const deadlineAt =
        input.deadlineAt ?? (defaultHours ? new Date(Date.now() + defaultHours * 3_600_000) : null);

      const ticket = await database.verificationTicket.create({
        data: {
          requesterIdentityId: session.identityId,
          verifierId: offering.verifierId,
          offeringId: offering.id,
          status: "quote_ready",
          categoriesText: JSON.stringify(input.categories),
          quotedUnitAmountMinor: quote.unitPriceMinor,
          quotedQuantity: quote.quantity,
          verifierSubtotalMinor: quote.verifierSubtotalMinor,
          commissionBps: policy?.percentageBps ?? 0,
          commissionFixedMinor: policy?.fixedMinor ?? 0,
          commissionAmountMinor: quote.platformCommissionMinor,
          verifierPayableMinor: quote.verifierPayableMinor,
          totalBeforeTaxMinor: quote.totalBeforeTaxMinor,
          quotedCurrency: quote.currency,
          quoteExpiresAt,
          commissionPolicyId: policy?.id ?? null,
          deadlineAt,
          candidates: {
            create: input.candidateIds.map((candidateId, index) => ({
              candidateId,
              consentStatus: "pending",
              baseAmountMinor: itemBreakdowns[index]?.baseAmountMinor ?? offering.unitPriceMinor,
              commissionAmountMinor: itemBreakdowns[index]?.commissionAmountMinor ?? 0,
              verifierPayableMinor:
                itemBreakdowns[index]?.verifierPayableMinor ?? offering.unitPriceMinor,
              financialStatus: "quoted",
            })),
          },
        },
        include: { candidates: true },
      });
      return success(ticket, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("verification-ticket-checkout", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "verifications/tickets/{ticketId}/checkout",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      if (session.persona !== "recruiter") throw new Error("forbidden");
      const ticketId = z.string().min(1).parse(request.params.ticketId);
      const database = getDatabase();
      const [ticket, identity, recruiter, approval, minRaw, maxRaw] = await Promise.all([
        database.verificationTicket.findUniqueOrThrow({ where: { id: ticketId } }),
        database.identity.findUniqueOrThrow({ where: { id: session.identityId } }),
        database.recruiterProfile.findUniqueOrThrow({ where: { identityId: session.identityId } }),
        database.paymentCapabilityApproval.findUnique({
          where: {
            provider_capability: {
              provider: "razorpay",
              capability: "verification_marketplace_collection",
            },
          },
        }),
        setting("payments.razorpay.verification.minAmountMinor"),
        setting("payments.razorpay.verification.maxAmountMinor"),
      ]);
      if (ticket.requesterIdentityId !== session.identityId) throw new Error("forbidden");
      if (recruiter.approvalStatus !== "approved") throw new Error("recruiter_not_approved");
      if (approval?.status !== "approved") throw new Error("verification_billing_not_approved");
      if (!ticket.totalBeforeTaxMinor || !ticket.quotedCurrency)
        throw new Error("verification_quote_missing");
      if (!ticket.quoteExpiresAt || ticket.quoteExpiresAt <= new Date())
        throw new Error("verification_quote_expired");
      if (!["quote_ready", "payment_failed"].includes(ticket.status))
        throw new Error("verification_checkout_not_allowed");
      const min = Number(minRaw || 0) || 0;
      const max = maxRaw ? Number(maxRaw) : null;
      if (ticket.totalBeforeTaxMinor < min || (max !== null && ticket.totalBeforeTaxMinor > max))
        throw new Error("verification_amount_outside_configured_bounds");

      const provider = await razorpay();
      const checkout = await provider.createCheckout({
        productId: ticket.id,
        amountMinor: ticket.totalBeforeTaxMinor,
        currency: ticket.quotedCurrency,
        billingMode: "one_time",
        quantity: 1,
        customerEmail: identity.displayEmail,
        ...(identity.displayName ? { customerName: identity.displayName } : {}),
        returnUrl: `${getEnv("APP_ORIGIN")}/verification?checkout=returned&ticket=${encodeURIComponent(ticket.id)}`,
        metadata: {
          purpose: "background_verification",
          verificationTicketId: ticket.id,
          requesterIdentityId: session.identityId,
        },
      });
      await database.verificationTicket.update({
        where: { id: ticket.id },
        data: {
          status: "payment_pending",
          paymentStatus: "pending",
          providerCheckoutSessionId: checkout.sessionId,
        },
      });
      return success(checkout, 201);
    } catch (error) {
      return toError(error);
    }
  },
});

const ConsentInput = z.object({ accepted: z.boolean() });

app.http("verification-ticket-candidate-consent", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "verifications/tickets/{ticketId}/candidates/{ticketCandidateId}/consent",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      const ticketId = z.string().min(1).parse(request.params.ticketId);
      const ticketCandidateId = z.string().min(1).parse(request.params.ticketCandidateId);
      const input = await parseBody(request, ConsentInput);
      const database = getDatabase();
      const candidate = await database.candidateProfile.findUniqueOrThrow({
        where: { identityId: session.identityId },
      });
      const item = await database.verificationTicketCandidate.findUniqueOrThrow({
        where: { id: ticketCandidateId },
        include: { ticket: true },
      });
      if (item.ticketId !== ticketId || item.candidateId !== candidate.id)
        throw new Error("forbidden");
      if (item.ticket.paymentStatus !== "paid") throw new Error("verification_not_paid");
      if (item.ticket.closedAt || item.ticket.accessRevokedAt)
        throw new Error("verification_ticket_closed");
      if (item.consentStatus !== "pending") throw new Error("verification_consent_already_decided");
      const now = new Date();
      await database.$transaction(async (tx) => {
        await tx.verificationTicketCandidate.update({
          where: { id: item.id },
          data: input.accepted
            ? { consentStatus: "accepted", consentedAt: now, verificationStatus: "pending" }
            : {
                consentStatus: "denied",
                consentWithdrawnAt: now,
                verificationStatus: "cancelled",
                financialStatus: "refund_due",
                verifierPayableStatus: "held",
              },
        });
        const remaining = await tx.verificationTicketCandidate.findMany({
          where: { ticketId },
          select: { consentStatus: true, verificationStatus: true, financialStatus: true },
        });
        const allAccepted = remaining.every((row) => row.consentStatus === "accepted");
        const allTerminal = remaining.every((row) =>
          new Set(["approved", "rejected", "cancelled"]).has(row.verificationStatus),
        );
        await tx.verificationTicket.update({
          where: { id: ticketId },
          data: {
            status: allTerminal
              ? "completed_with_refund_due"
              : allAccepted
                ? "in_progress"
                : "awaiting_consent",
            ...(allAccepted ? { consentedAt: now } : {}),
            ...(allTerminal ? { closedAt: now, accessRevokedAt: now } : {}),
          },
        });
        await tx.auditLog.create({
          data: {
            actorIdentityId: session.identityId,
            action: input.accepted ? "verification.consent.accept" : "verification.consent.deny",
            entityType: "VerificationTicketCandidate",
            entityId: item.id,
            metadataText: JSON.stringify({ ticketId }),
          },
        });
      });
      return success({ accepted: input.accepted, refundRequired: !input.accepted });
    } catch (error) {
      return toError(error);
    }
  },
});

const ClaimResult = z
  .object({
    claimId: z.string().min(1),
    status: z.enum(["verified", "discrepancy", "unable_to_verify"]),
    reason: z.string().trim().max(2000).optional(),
    sourceMethod: z.string().trim().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status !== "verified" && !value.reason)
      ctx.addIssue({
        code: "custom",
        message: "A reason is required for a discrepancy or unverifiable claim",
      });
  });

const CompleteCandidate = z
  .object({
    outcome: z.enum(["approved", "rejected"]),
    reason: z.string().trim().max(2000).optional(),
    sourceMethod: z.string().trim().max(500).optional(),
    claims: z.array(ClaimResult).max(200).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.outcome === "rejected" && !value.reason)
      ctx.addIssue({ code: "custom", message: "A rejection reason is required" });
  });

app.http("verification-ticket-candidate-complete", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "verifications/tickets/{ticketId}/candidates/{ticketCandidateId}/complete",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      const ticketId = z.string().min(1).parse(request.params.ticketId);
      const ticketCandidateId = z.string().min(1).parse(request.params.ticketCandidateId);
      const input = await parseBody(request, CompleteCandidate);
      const database = getDatabase();
      const verifier = await database.verifierProfile.findUniqueOrThrow({
        where: { identityId: session.identityId },
      });
      if (verifier.approvalStatus !== "approved") throw new Error("forbidden");
      const item = await database.verificationTicketCandidate.findUniqueOrThrow({
        where: { id: ticketCandidateId },
        include: { ticket: true },
      });
      if (item.ticketId !== ticketId || item.ticket.verifierId !== verifier.id)
        throw new Error("forbidden");
      if (item.ticket.paymentStatus !== "paid") throw new Error("verification_payment_not_clear");
      if (item.ticket.closedAt || item.ticket.accessRevokedAt)
        throw new Error("verification_ticket_closed");
      if (item.consentStatus !== "accepted") throw new Error("candidate_consent_required");
      if (item.verificationStatus !== "pending")
        throw new Error("verification_candidate_already_completed");
      if (item.refundAmountMinor > 0 || new Set(["refunded", "held"]).has(item.financialStatus))
        throw new Error("verification_financial_hold");
      const claims = input.claims.length
        ? await database.verificationClaim.findMany({
            where: {
              id: { in: input.claims.map((claim) => claim.claimId) },
              ticketId,
              candidateId: item.candidateId,
            },
          })
        : [];
      if (claims.length !== input.claims.length) throw new Error("verification_claim_not_found");
      const now = new Date();
      const refundOnDeadlineMiss = (await setting("verification.refundOnDeadlineMiss")) !== "false";
      const missedDeadline = Boolean(item.ticket.deadlineAt && item.ticket.deadlineAt < now);
      const refundDue = missedDeadline && refundOnDeadlineMiss;

      await database.$transaction(async (tx) => {
        for (const result of input.claims) {
          await tx.verificationClaim.update({
            where: { id: result.claimId },
            data: {
              status: result.status,
              outcomeReason: result.reason ?? null,
              sourceMethod: result.sourceMethod ?? input.sourceMethod ?? null,
            },
          });
        }
        await tx.verificationTicketCandidate.update({
          where: { id: item.id },
          data: {
            verificationStatus: input.outcome,
            outcomeReason: input.reason ?? null,
            completedAt: now,
            financialStatus: refundDue ? "refund_due" : "earned",
            verifierPayableStatus: refundDue ? "held" : "payable",
            verifierPayableEarnedAt: refundDue ? null : now,
          },
        });
        const rows = await tx.verificationTicketCandidate.findMany({
          where: { ticketId },
          select: { verificationStatus: true, verifierPayableStatus: true, financialStatus: true },
        });
        const allTerminal = rows.every((row) =>
          new Set(["approved", "rejected", "cancelled"]).has(row.verificationStatus),
        );
        const anyRefundDue = rows.some((row) => row.financialStatus === "refund_due");
        if (allTerminal) {
          await tx.verificationTicket.update({
            where: { id: ticketId },
            data: {
              status: anyRefundDue ? "completed_with_refund_due" : "completed",
              closedAt: now,
              accessRevokedAt: now,
              verifierPayableStatus: rows.some((row) => row.verifierPayableStatus === "payable")
                ? "partially_payable"
                : "not_earned",
              verifierPayableEarnedAt: rows.some((row) => row.verifierPayableStatus === "payable")
                ? now
                : null,
            },
          });
        }
        await tx.auditLog.create({
          data: {
            actorIdentityId: session.identityId,
            action: "verification.candidate.complete",
            entityType: "VerificationTicketCandidate",
            entityId: item.id,
            metadataText: JSON.stringify({
              ticketId,
              outcome: input.outcome,
              claimCount: input.claims.length,
              missedDeadline,
              refundDue,
            }),
          },
        });
      });
      return success({ outcome: input.outcome, payable: !refundDue, refundDue, missedDeadline });
    } catch (error) {
      return toError(error);
    }
  },
});
