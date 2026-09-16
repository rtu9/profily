import { createHash } from "node:crypto";
import { getPrisma } from "@app/db";
import { addBillingPeriod } from "@app/domain";
import { getEnv } from "@app/shared";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { parseBody, success, toError } from "../http.js";
import { dodo } from "../runtime.js";

const PlanAudience = z.enum(["candidate", "recruiter"]);
const Metadata = z.record(z.string(), z.unknown());
const WebhookEnvelope = z.object({
  type: z.string().min(1),
  timestamp: z.coerce.date(),
  data: z.unknown(),
});
const PaymentPayload = z
  .object({
    payment_id: z.string().min(1),
    checkout_session_id: z.string().nullish(),
    subscription_id: z.string().nullish(),
    status: z.string().nullish(),
    total_amount: z.number().int().nonnegative(),
    currency: z.string().min(3).max(8),
    tax: z.number().int().nonnegative().nullish(),
    settlement_amount: z.number().int().nonnegative().nullish(),
    settlement_currency: z.string().min(3).max(8).nullish(),
    updated_at: z.coerce.date().nullish(),
    metadata: Metadata.default({}),
    customer: z.object({ customer_id: z.string().nullish() }).passthrough().nullish(),
  })
  .passthrough();
const SubscriptionPayload = z
  .object({
    subscription_id: z.string().min(1),
    status: z.string().min(1),
    product_id: z.string().nullish(),
    next_billing_date: z.coerce.date().nullish(),
    expires_at: z.coerce.date().nullish(),
    cancel_at_next_billing_date: z.boolean().default(false),
    metadata: Metadata.default({}),
  })
  .passthrough();
const RefundPayload = z
  .object({
    refund_id: z.string().min(1),
    payment_id: z.string().min(1),
    status: z.string().min(1),
    amount: z.number().int().nonnegative().nullish(),
    currency: z.string().min(3).max(8).nullish(),
    reason: z.string().nullish(),
    metadata: Metadata.default({}),
  })
  .passthrough();
const DisputePayload = z
  .object({
    dispute_id: z.string().min(1),
    payment_id: z.string().min(1),
    dispute_status: z.string().min(1),
    dispute_stage: z.string().nullish(),
    amount: z.union([z.string(), z.number()]).transform(String),
    currency: z.string().min(3).max(8),
    remarks: z.string().nullish(),
  })
  .passthrough();

function metadataString(metadata: Record<string, unknown>, key: string): string | undefined {
  const value = metadata[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function paymentStateFromEvent(type: string, payloadStatus?: string | null): string {
  if (type === "payment.succeeded") return "succeeded";
  if (type === "payment.failed") return "failed";
  if (type === "payment.cancelled") return "cancelled";
  if (type === "payment.processing") return "processing";
  return payloadStatus ?? "unknown";
}

function latestDate(...values: Array<Date | null | undefined>): Date | null {
  const dates = values.filter((value): value is Date => Boolean(value));
  return dates.length ? new Date(Math.max(...dates.map((value) => value.getTime()))) : null;
}

function isNewerOrEqual(incoming: Date, existing?: Date | null): boolean {
  return !existing || incoming.getTime() >= existing.getTime();
}

async function resolvePlanContext(
  db: Pick<ReturnType<typeof getPrisma>, "subscriptionRecord" | "planVersion">,
  metadata: Record<string, unknown>,
  subscriptionId?: string | null,
  productId?: string | null,
) {
  let identityId = metadataString(metadata, "identityId");
  let planVersionId = metadataString(metadata, "planVersionId");
  const existingSubscription = subscriptionId
    ? await db.subscriptionRecord.findUnique({ where: { externalSubscriptionId: subscriptionId } })
    : null;
  identityId ??= existingSubscription?.identityId;
  planVersionId ??= existingSubscription?.planVersionId;
  if (!planVersionId && productId) {
    planVersionId = (
      await db.planVersion.findFirst({
        where: { provider: "dodo", externalProductId: productId },
        select: { id: true },
      })
    )?.id;
  }
  return { identityId, planVersionId, existingSubscription };
}

async function attachOrphanFinancialEvents(
  db: Pick<ReturnType<typeof getPrisma>, "refundRecord" | "disputeRecord">,
  paymentRecordId: string,
  externalPaymentId: string,
) {
  await Promise.all([
    db.refundRecord.updateMany({
      where: { externalPaymentId, paymentRecordId: null },
      data: { paymentRecordId },
    }),
    db.disputeRecord.updateMany({
      where: { externalPaymentId, paymentRecordId: null },
      data: { paymentRecordId },
    }),
  ]);
}

async function recomputePaymentFlags(
  db: Pick<ReturnType<typeof getPrisma>, "refundRecord" | "disputeRecord" | "paymentRecord">,
  paymentId: string,
) {
  const payment = await db.paymentRecord.findUniqueOrThrow({ where: { id: paymentId } });
  const [refunds, disputes] = await Promise.all([
    db.refundRecord.findMany({
      where: { paymentRecordId: payment.id, status: "succeeded" },
      select: { amountMinor: true },
    }),
    db.disputeRecord.findMany({ where: { paymentRecordId: payment.id }, select: { status: true } }),
  ]);
  const refundedAmountMinor = refunds.reduce((sum, refund) => sum + refund.amountMinor, 0);
  const disputed = disputes.some((dispute) =>
    new Set([
      "dispute_opened",
      "dispute_accepted",
      "dispute_lost",
      "opened",
      "accepted",
      "lost",
    ]).has(dispute.status),
  );
  const financialStatus =
    refundedAmountMinor >= payment.amountMinor && payment.amountMinor > 0
      ? "refunded"
      : refundedAmountMinor > 0
        ? "partially_refunded"
        : payment.status;
  return db.paymentRecord.update({
    where: { id: payment.id },
    data: { refundedAmountMinor, disputed, status: financialStatus },
  });
}

async function upsertPlanGrant(
  db: Pick<ReturnType<typeof getPrisma>, "entitlementGrant">,
  input: {
    dedupeKey: string;
    identityId: string;
    planVersionId: string;
    source: string;
    sourceReference: string;
    startsAt: Date;
    endsAt: Date | null;
    revokedAt?: Date | null;
  },
) {
  const existing = await db.entitlementGrant.findUnique({ where: { dedupeKey: input.dedupeKey } });
  if (existing) {
    return db.entitlementGrant.update({
      where: { id: existing.id },
      data: {
        planVersionId: input.planVersionId,
        endsAt: input.endsAt,
        revokedAt: input.revokedAt ?? null,
      },
    });
  }
  return db.entitlementGrant.create({
    data: {
      identityId: input.identityId,
      planVersionId: input.planVersionId,
      source: input.source,
      sourceReference: input.sourceReference,
      dedupeKey: input.dedupeKey,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      revokedAt: input.revokedAt ?? null,
    },
  });
}

async function recordCouponRedemption(
  db: Pick<
    ReturnType<typeof getPrisma>,
    "couponReservation" | "couponRedemption" | "couponDefinition"
  >,
  input: {
    reservationId?: string;
    couponId?: string;
    identityId: string;
    paymentRecordId: string;
    externalPaymentId: string;
  },
) {
  if (!input.reservationId || !input.couponId) return;
  const reservation = await db.couponReservation.findUnique({ where: { id: input.reservationId } });
  if (
    !reservation ||
    reservation.couponId !== input.couponId ||
    reservation.identityId !== input.identityId
  )
    return;
  const existing = await db.couponRedemption.findUnique({
    where: { externalPaymentId: input.externalPaymentId },
  });
  if (existing) return;
  await db.couponRedemption.create({
    data: {
      couponId: input.couponId,
      identityId: input.identityId,
      reservationId: reservation.id,
      paymentRecordId: input.paymentRecordId,
      externalPaymentId: input.externalPaymentId,
    },
  });
  await Promise.all([
    db.couponReservation.update({ where: { id: reservation.id }, data: { status: "redeemed" } }),
    db.couponDefinition.update({
      where: { id: input.couponId },
      data: { redemptionCount: { increment: 1 } },
    }),
  ]);
}

async function createVerifierAdjustment(
  db: Pick<ReturnType<typeof getPrisma>, "verifierBalanceAdjustment">,
  input: {
    dedupeKey: string;
    verifierId: string;
    currency: string;
    amountMinor: number;
    reason: string;
    ticketId: string;
  },
) {
  if (input.amountMinor === 0) return;
  await db.verifierBalanceAdjustment.upsert({
    where: { dedupeKey: input.dedupeKey },
    update: {},
    create: {
      dedupeKey: input.dedupeKey,
      verifierId: input.verifierId,
      currency: input.currency,
      amountMinor: input.amountMinor,
      reason: input.reason.slice(0, 1200),
      ticketId: input.ticketId,
      status: "open",
    },
  });
}

async function applyVerificationFinancialHold(
  db: Pick<
    ReturnType<typeof getPrisma>,
    "verificationTicket" | "verificationTicketCandidate" | "verifierBalanceAdjustment"
  >,
  input: {
    ticketId: string;
    reasonKey: string;
    reasonText: string;
    terminalLoss: boolean;
    candidateId?: string;
  },
) {
  const ticket = await db.verificationTicket.findUniqueOrThrow({
    where: { id: input.ticketId },
    include: { candidates: true },
  });
  const affected = input.candidateId
    ? ticket.candidates.filter((candidate) => candidate.id === input.candidateId)
    : ticket.candidates;
  for (const item of affected) {
    if (item.verifierPayableStatus === "paid" && input.terminalLoss && item.verifierPayableMinor) {
      await createVerifierAdjustment(db, {
        dedupeKey: `${input.reasonKey}:${item.id}`,
        verifierId: ticket.verifierId,
        currency: ticket.quotedCurrency ?? "USD",
        amountMinor: -item.verifierPayableMinor,
        reason: input.reasonText,
        ticketId: ticket.id,
      });
    } else if (new Set(["payable", "allocated", "not_earned"]).has(item.verifierPayableStatus)) {
      await db.verificationTicketCandidate.update({
        where: { id: item.id },
        data: {
          verifierPayableStatus: "held",
          financialStatus: input.terminalLoss ? "refunded_or_lost" : "financial_hold",
        },
      });
    }
  }
}

async function maybeRestoreVerificationPayables(
  db: Pick<ReturnType<typeof getPrisma>, "verificationTicket" | "verificationTicketCandidate">,
  ticketId: string,
) {
  const ticket = await db.verificationTicket.findUniqueOrThrow({
    where: { id: ticketId },
    include: { candidates: true },
  });
  if (ticket.paymentStatus !== "paid") return;
  for (const item of ticket.candidates) {
    if (
      item.verifierPayableStatus === "held" &&
      item.refundAmountMinor === 0 &&
      new Set(["approved", "rejected"]).has(item.verificationStatus)
    ) {
      await db.verificationTicketCandidate.update({
        where: { id: item.id },
        data: { verifierPayableStatus: "payable", financialStatus: "paid" },
      });
    }
  }
}

async function processPaymentEvent(
  db: ReturnType<typeof getPrisma>,
  type: string,
  eventTimestamp: Date,
  rawData: unknown,
) {
  const data = PaymentPayload.parse(rawData);
  const metadata = data.metadata;
  const metadataPurpose = metadataString(metadata, "purpose");
  const subscriptionContext = data.subscription_id
    ? await db.subscriptionRecord.findUnique({
        where: { externalSubscriptionId: data.subscription_id },
      })
    : null;
  const purpose =
    metadataPurpose ??
    (metadataString(metadata, "verificationTicketId") ? "background_verification" : undefined) ??
    (subscriptionContext ? "plan" : undefined);
  if (!purpose || !new Set(["plan", "background_verification"]).has(purpose)) return;

  const planContext =
    purpose === "plan"
      ? await resolvePlanContext(db, metadata, data.subscription_id, null)
      : { identityId: undefined, planVersionId: undefined, existingSubscription: null };
  const identityId =
    purpose === "plan" ? planContext.identityId : metadataString(metadata, "requesterIdentityId");
  const purposeReferenceId =
    purpose === "plan"
      ? planContext.planVersionId
      : metadataString(metadata, "verificationTicketId");
  if (!identityId || !purposeReferenceId) throw new Error("dodo_webhook_missing_local_reference");

  const status = paymentStateFromEvent(type, data.status);
  const existing = await db.paymentRecord.findUnique({
    where: { externalPaymentId: data.payment_id },
  });
  if (existing && !isNewerOrEqual(eventTimestamp, existing.providerUpdatedAt)) return;
  const firstSuccess = status === "succeeded" && !existing?.succeededAt;
  const payment = await db.paymentRecord.upsert({
    where: { externalPaymentId: data.payment_id },
    update: {
      externalCheckoutSessionId:
        data.checkout_session_id ?? existing?.externalCheckoutSessionId ?? null,
      externalSubscriptionId: data.subscription_id ?? existing?.externalSubscriptionId ?? null,
      amountMinor: data.total_amount,
      currency: data.currency.toUpperCase(),
      taxMinor: data.tax ?? null,
      settlementAmountMinor: data.settlement_amount ?? null,
      settlementCurrency: data.settlement_currency?.toUpperCase() ?? null,
      status,
      ...(status === "succeeded" && !existing?.succeededAt ? { succeededAt: eventTimestamp } : {}),
      providerUpdatedAt: eventTimestamp,
      metadataText: JSON.stringify(metadata),
    },
    create: {
      identityId,
      provider: "dodo",
      externalPaymentId: data.payment_id,
      externalCheckoutSessionId: data.checkout_session_id ?? null,
      purpose,
      purposeReferenceId,
      planVersionId: purpose === "plan" ? purposeReferenceId : null,
      externalSubscriptionId: data.subscription_id ?? null,
      amountMinor: data.total_amount,
      currency: data.currency.toUpperCase(),
      taxMinor: data.tax ?? null,
      settlementAmountMinor: data.settlement_amount ?? null,
      settlementCurrency: data.settlement_currency?.toUpperCase() ?? null,
      status,
      succeededAt: status === "succeeded" ? eventTimestamp : null,
      providerUpdatedAt: eventTimestamp,
      metadataText: JSON.stringify(metadata),
    },
  });
  await attachOrphanFinancialEvents(db, payment.id, data.payment_id);
  const reconciledPayment = await recomputePaymentFlags(db, payment.id);
  if (data.customer?.customer_id) {
    await db.paymentCustomer.upsert({
      where: { identityId },
      update: { externalCustomerId: data.customer.customer_id },
      create: { identityId, provider: "dodo", externalCustomerId: data.customer.customer_id },
    });
  }

  if (purpose === "plan") {
    const version = await db.planVersion.findUniqueOrThrow({
      where: { id: purposeReferenceId },
      include: { plan: true },
    });
    const identity = await db.identity.findUniqueOrThrow({ where: { id: identityId } });
    if (identity.persona && identity.persona !== version.plan.audience)
      throw new Error("dodo_plan_audience_mismatch");

    if (
      firstSuccess &&
      reconciledPayment.refundedAmountMinor < reconciledPayment.amountMinor &&
      !reconciledPayment.disputed
    ) {
      if (version.billingMode === "one_time") {
        const endsAt = version.accessDurationDays
          ? new Date(eventTimestamp.getTime() + version.accessDurationDays * 86_400_000)
          : null;
        await upsertPlanGrant(db, {
          dedupeKey: `dodo:payment:${data.payment_id}`,
          identityId,
          planVersionId: version.id,
          source: "dodo_payment",
          sourceReference: data.payment_id,
          startsAt: eventTimestamp,
          endsAt,
        });
      } else if (
        version.billingMode === "recurring" &&
        data.subscription_id &&
        version.intervalUnit &&
        version.intervalCount
      ) {
        const dedupeKey = `dodo:subscription:${data.subscription_id}`;
        const existingGrant = await db.entitlementGrant.findUnique({ where: { dedupeKey } });
        const periodStart =
          existingGrant?.endsAt && existingGrant.endsAt > eventTimestamp
            ? existingGrant.endsAt
            : eventTimestamp;
        const endsAt = addBillingPeriod(
          periodStart,
          z.enum(["Day", "Week", "Month", "Year"]).parse(version.intervalUnit),
          version.intervalCount,
        );
        await upsertPlanGrant(db, {
          dedupeKey,
          identityId,
          planVersionId: version.id,
          source: "dodo_subscription",
          sourceReference: data.subscription_id,
          startsAt: existingGrant?.startsAt ?? eventTimestamp,
          endsAt,
        });
        await db.subscriptionRecord.upsert({
          where: { externalSubscriptionId: data.subscription_id },
          update: {
            identityId,
            planVersionId: version.id,
            status: "paid_pending_sync",
            providerUpdatedAt: eventTimestamp,
          },
          create: {
            identityId,
            provider: "dodo",
            externalSubscriptionId: data.subscription_id,
            planVersionId: version.id,
            status: "paid_pending_sync",
            providerUpdatedAt: eventTimestamp,
          },
        });
      }
      const couponReservationId = metadataString(metadata, "couponReservationId");
      const couponId = metadataString(metadata, "couponId");
      const couponInput: {
        reservationId?: string;
        couponId?: string;
        identityId: string;
        paymentRecordId: string;
        externalPaymentId: string;
      } = {
        identityId,
        paymentRecordId: payment.id,
        externalPaymentId: data.payment_id,
      };
      if (couponReservationId) couponInput.reservationId = couponReservationId;
      if (couponId) couponInput.couponId = couponId;
      await recordCouponRedemption(db, couponInput);
    }
    if (new Set(["failed", "cancelled"]).has(status) && !existing?.succeededAt) {
      const reservationId = metadataString(metadata, "couponReservationId");
      if (reservationId)
        await db.couponReservation.updateMany({
          where: { id: reservationId, status: "reserved" },
          data: { status: "released" },
        });
    }
  }

  if (purpose === "background_verification") {
    const ticket = await db.verificationTicket.findUniqueOrThrow({
      where: { id: purposeReferenceId },
      include: { candidates: true },
    });
    if (ticket.requesterIdentityId !== identityId)
      throw new Error("dodo_verification_requester_mismatch");
    if (ticket.quotedCurrency && ticket.quotedCurrency !== data.currency.toUpperCase())
      throw new Error("dodo_verification_currency_mismatch");
    if (status === "succeeded") {
      if (ticket.totalBeforeTaxMinor && data.total_amount < ticket.totalBeforeTaxMinor)
        throw new Error("dodo_verification_amount_below_quote");
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: {
          status: ticket.candidates.every((candidate) => candidate.consentStatus === "accepted")
            ? "in_progress"
            : "awaiting_consent",
          paymentStatus: "paid",
          paymentReferenceId: payment.id,
          providerPaymentId: data.payment_id,
          grossCollectedMinor: data.total_amount,
          providerTaxMinor: data.tax ?? null,
          netReceivedMinor: data.settlement_amount ?? null,
        },
      });
      await db.verificationTicketCandidate.updateMany({
        where: { ticketId: ticket.id },
        data: { financialStatus: "paid" },
      });
      if (reconciledPayment.refundedAmountMinor >= reconciledPayment.amountMinor) {
        await db.verificationTicket.update({
          where: { id: ticket.id },
          data: { status: "refunded", paymentStatus: "refunded" },
        });
        await db.verificationTicketCandidate.updateMany({
          where: { ticketId: ticket.id },
          data: { financialStatus: "refunded", verifierPayableStatus: "held" },
        });
      } else if (reconciledPayment.refundedAmountMinor > 0 || reconciledPayment.disputed) {
        await db.verificationTicket.update({
          where: { id: ticket.id },
          data: {
            status: "financial_review",
            paymentStatus:
              reconciledPayment.refundedAmountMinor > 0 ? "partially_refunded" : "disputed",
          },
        });
        await db.verificationTicketCandidate.updateMany({
          where: { ticketId: ticket.id, verifierPayableStatus: { not: "paid" } },
          data: { financialStatus: "held", verifierPayableStatus: "held" },
        });
      }
    } else if (status === "failed" && !existing?.succeededAt) {
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: { status: "payment_failed", paymentStatus: "failed" },
      });
    } else if (status === "cancelled" && !existing?.succeededAt) {
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: { status: "quote_ready", paymentStatus: "cancelled" },
      });
    }
  }
}

async function processSubscriptionEvent(
  db: ReturnType<typeof getPrisma>,
  type: string,
  eventTimestamp: Date,
  rawData: unknown,
) {
  const data = SubscriptionPayload.parse(rawData);
  const context = await resolvePlanContext(
    db,
    data.metadata,
    data.subscription_id,
    data.product_id,
  );
  if (!context.identityId || !context.planVersionId) return;
  const version = await db.planVersion.findUniqueOrThrow({ where: { id: context.planVersionId } });
  if (version.billingMode !== "recurring") return;
  const existing = context.existingSubscription;
  if (existing && !isNewerOrEqual(eventTimestamp, existing.providerUpdatedAt)) return;
  const currentPeriodEnd = latestDate(data.next_billing_date, data.expires_at);
  const record = await db.subscriptionRecord.upsert({
    where: { externalSubscriptionId: data.subscription_id },
    update: {
      identityId: context.identityId,
      planVersionId: version.id,
      status: data.status,
      currentPeriodEnd,
      cancelAtPeriodEnd: data.cancel_at_next_billing_date,
      providerUpdatedAt: eventTimestamp,
    },
    create: {
      identityId: context.identityId,
      provider: "dodo",
      externalSubscriptionId: data.subscription_id,
      planVersionId: version.id,
      status: data.status,
      currentPeriodEnd,
      cancelAtPeriodEnd: data.cancel_at_next_billing_date,
      providerUpdatedAt: eventTimestamp,
    },
  });
  const succeededPaymentCandidate = await db.paymentRecord.findFirst({
    where: { externalSubscriptionId: data.subscription_id, succeededAt: { not: null } },
    orderBy: { succeededAt: "desc" },
  });
  const succeededPayment =
    succeededPaymentCandidate &&
    succeededPaymentCandidate.refundedAmountMinor < succeededPaymentCandidate.amountMinor &&
    !succeededPaymentCandidate.disputed
      ? succeededPaymentCandidate
      : null;
  const grantAllowed = Boolean(succeededPayment) || version.trialPeriodDays > 0;
  const terminal =
    new Set(["failed", "expired"]).has(record.status) ||
    (record.status === "cancelled" && !record.cancelAtPeriodEnd);
  if (grantAllowed) {
    const fallbackEnd =
      version.intervalUnit && version.intervalCount
        ? addBillingPeriod(
            eventTimestamp,
            z.enum(["Day", "Week", "Month", "Year"]).parse(version.intervalUnit),
            version.intervalCount,
          )
        : eventTimestamp;
    await upsertPlanGrant(db, {
      dedupeKey: `dodo:subscription:${data.subscription_id}`,
      identityId: context.identityId,
      planVersionId: version.id,
      source: "dodo_subscription",
      sourceReference: data.subscription_id,
      startsAt: eventTimestamp,
      endsAt: currentPeriodEnd ?? fallbackEnd,
      revokedAt: terminal ? eventTimestamp : null,
    });
  }
  if (type === "subscription.on_hold" && !currentPeriodEnd) {
    await db.entitlementGrant.updateMany({
      where: { dedupeKey: `dodo:subscription:${data.subscription_id}`, endsAt: null },
      data: { endsAt: eventTimestamp },
    });
  }
}

async function processRefundEvent(
  db: ReturnType<typeof getPrisma>,
  eventTimestamp: Date,
  rawData: unknown,
) {
  const data = RefundPayload.parse(rawData);
  const payment = await db.paymentRecord.findUnique({
    where: { externalPaymentId: data.payment_id },
  });
  const existing = await db.refundRecord.findUnique({
    where: { externalRefundId: data.refund_id },
  });
  if (existing && !isNewerOrEqual(eventTimestamp, existing.providerUpdatedAt)) return;
  const firstSuccess = data.status === "succeeded" && !existing?.succeededAt;
  const refund = await db.refundRecord.upsert({
    where: { externalRefundId: data.refund_id },
    update: {
      paymentRecordId: payment?.id ?? existing?.paymentRecordId ?? null,
      amountMinor: data.amount ?? existing?.amountMinor ?? 0,
      currency: (data.currency ?? existing?.currency ?? payment?.currency ?? "USD").toUpperCase(),
      status: data.status,
      ...(data.status === "succeeded" && !existing?.succeededAt
        ? { succeededAt: eventTimestamp }
        : {}),
      reason: data.reason ?? null,
      providerUpdatedAt: eventTimestamp,
    },
    create: {
      provider: "dodo",
      externalRefundId: data.refund_id,
      paymentRecordId: payment?.id ?? null,
      externalPaymentId: data.payment_id,
      amountMinor: data.amount ?? 0,
      currency: (data.currency ?? payment?.currency ?? "USD").toUpperCase(),
      status: data.status,
      succeededAt: data.status === "succeeded" ? eventTimestamp : null,
      reason: data.reason ?? null,
      providerUpdatedAt: eventTimestamp,
    },
  });

  const refundRequestId = metadataString(data.metadata, "verificationRefundRequestId");
  const ticketCandidateReference = metadataString(data.metadata, "verificationTicketCandidateId");
  const localRequest = refundRequestId
    ? await db.verificationRefundRequest.findUnique({ where: { id: refundRequestId } })
    : await db.verificationRefundRequest.findFirst({ where: { providerRefundId: data.refund_id } });
  if (
    localRequest &&
    (!localRequest.providerUpdatedAt ||
      isNewerOrEqual(eventTimestamp, localRequest.providerUpdatedAt))
  ) {
    const localStatus =
      data.status === "succeeded"
        ? "succeeded"
        : data.status === "failed"
          ? "failed"
          : data.status === "review"
            ? "review"
            : "processing";
    await db.verificationRefundRequest.update({
      where: { id: localRequest.id },
      data: {
        providerRefundId: data.refund_id,
        providerStatus: data.status,
        status: localStatus,
        providerFailureCode: data.status === "failed" ? "DODO_REFUND_FAILED" : null,
        providerFailureReason:
          data.status === "failed" ? (data.reason ?? "Dodo refund failed") : null,
        completedAt: data.status === "succeeded" ? eventTimestamp : null,
        providerUpdatedAt: eventTimestamp,
      },
    });
    if (data.status === "failed") {
      await db.verificationTicketCandidate.updateMany({
        where: { id: localRequest.ticketCandidateId, financialStatus: "refund_pending" },
        data: { financialStatus: "refund_due", verifierPayableStatus: "held" },
      });
    }
  }

  if (!payment) return;
  const updatedPayment = await recomputePaymentFlags(db, payment.id);
  if (!firstSuccess) return;

  if (payment.purpose === "plan") {
    if (updatedPayment.refundedAmountMinor >= payment.amountMinor) {
      if (payment.externalSubscriptionId) {
        const newerCandidates = await db.paymentRecord.findMany({
          where: {
            externalSubscriptionId: payment.externalSubscriptionId,
            succeededAt: { gt: payment.succeededAt ?? payment.providerUpdatedAt ?? eventTimestamp },
          },
          orderBy: { succeededAt: "desc" },
          take: 10,
        });
        const newerPaid = newerCandidates.find(
          (candidate) =>
            candidate.refundedAmountMinor < candidate.amountMinor && !candidate.disputed,
        );
        if (!newerPaid)
          await db.entitlementGrant.updateMany({
            where: { dedupeKey: `dodo:subscription:${payment.externalSubscriptionId}` },
            data: { revokedAt: eventTimestamp },
          });
      } else {
        await db.entitlementGrant.updateMany({
          where: { dedupeKey: `dodo:payment:${payment.externalPaymentId}` },
          data: { revokedAt: eventTimestamp },
        });
      }
    }
    return;
  }

  if (payment.purpose === "background_verification" && payment.purposeReferenceId) {
    const ticket = await db.verificationTicket.findUniqueOrThrow({
      where: { id: payment.purposeReferenceId },
      include: { candidates: true },
    });
    const candidateReference = ticketCandidateReference;
    const fullRefund = updatedPayment.refundedAmountMinor >= payment.amountMinor;
    if (fullRefund) {
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: { paymentStatus: "refunded", status: "refunded" },
      });
      for (const item of ticket.candidates) {
        const preTaxItem = (item.baseAmountMinor ?? 0) + (item.commissionAmountMinor ?? 0);
        await db.verificationTicketCandidate.update({
          where: { id: item.id },
          data: {
            refundAmountMinor: preTaxItem,
            financialStatus: "refunded",
            verifierPayableStatus: item.verifierPayableStatus === "paid" ? "paid" : "held",
          },
        });
      }
      await applyVerificationFinancialHold(db, {
        ticketId: ticket.id,
        reasonKey: `refund:${refund.externalRefundId}`,
        reasonText: `Customer payment was fully refunded by Dodo (${refund.externalRefundId}).`,
        terminalLoss: true,
      });
    } else if (
      candidateReference &&
      ticket.candidates.some((candidate) => candidate.id === candidateReference)
    ) {
      const item = ticket.candidates.find((candidate) => candidate.id === candidateReference);
      if (!item) return;
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: { paymentStatus: "partially_refunded", status: "financial_review" },
      });
      const preTaxItem = (item.baseAmountMinor ?? 0) + (item.commissionAmountMinor ?? 0);
      await db.verificationTicketCandidate.update({
        where: { id: item.id },
        data: {
          refundAmountMinor: preTaxItem,
          financialStatus: "refunded",
          verifierPayableStatus: item.verifierPayableStatus === "paid" ? "paid" : "held",
        },
      });
      await applyVerificationFinancialHold(db, {
        ticketId: ticket.id,
        candidateId: item.id,
        reasonKey: `refund:${refund.externalRefundId}`,
        reasonText: `Candidate-level BGV payment was refunded by Dodo (${refund.externalRefundId}).`,
        terminalLoss: true,
      });
    } else {
      // An owner-issued/manual partial refund without item metadata is ambiguous.
      // Fail closed for unpaid verifier money until an admin reconciles allocation.
      await db.verificationTicket.update({
        where: { id: ticket.id },
        data: { paymentStatus: "partially_refunded", status: "financial_review" },
      });
      await applyVerificationFinancialHold(db, {
        ticketId: ticket.id,
        reasonKey: `refund-review:${refund.externalRefundId}`,
        reasonText: `A partial Dodo refund requires candidate-level allocation review (${refund.externalRefundId}).`,
        terminalLoss: false,
      });
    }
  }
}

async function processDisputeEvent(
  db: ReturnType<typeof getPrisma>,
  type: string,
  eventTimestamp: Date,
  rawData: unknown,
) {
  const data = DisputePayload.parse(rawData);
  const payment = await db.paymentRecord.findUnique({
    where: { externalPaymentId: data.payment_id },
  });
  const existingDispute = await db.disputeRecord.findUnique({
    where: { externalDisputeId: data.dispute_id },
  });
  if (existingDispute && !isNewerOrEqual(eventTimestamp, existingDispute.providerUpdatedAt)) return;
  await db.disputeRecord.upsert({
    where: { externalDisputeId: data.dispute_id },
    update: {
      paymentRecordId: payment?.id ?? null,
      amountText: data.amount,
      currency: data.currency.toUpperCase(),
      stage: data.dispute_stage ?? null,
      status: data.dispute_status,
      remarks: data.remarks ?? null,
      providerUpdatedAt: eventTimestamp,
    },
    create: {
      provider: "dodo",
      externalDisputeId: data.dispute_id,
      paymentRecordId: payment?.id ?? null,
      externalPaymentId: data.payment_id,
      amountText: data.amount,
      currency: data.currency.toUpperCase(),
      stage: data.dispute_stage ?? null,
      status: data.dispute_status,
      remarks: data.remarks ?? null,
      providerUpdatedAt: eventTimestamp,
    },
  });
  if (!payment) return;
  const updatedPayment = await recomputePaymentFlags(db, payment.id);
  const terminalLoss = type === "dispute.lost" || type === "dispute.accepted";
  const resolvedFavourably = new Set(["dispute.won", "dispute.cancelled", "dispute.expired"]).has(
    type,
  );

  if (payment.purpose === "plan") {
    const dedupeKey = payment.externalSubscriptionId
      ? `dodo:subscription:${payment.externalSubscriptionId}`
      : `dodo:payment:${payment.externalPaymentId}`;
    if (updatedPayment.disputed)
      await db.entitlementGrant.updateMany({
        where: { dedupeKey },
        data: { revokedAt: eventTimestamp },
      });
    if (resolvedFavourably && updatedPayment.refundedAmountMinor < payment.amountMinor)
      await db.entitlementGrant.updateMany({ where: { dedupeKey }, data: { revokedAt: null } });
  }

  if (payment.purpose === "background_verification" && payment.purposeReferenceId) {
    if (
      resolvedFavourably &&
      !updatedPayment.disputed &&
      updatedPayment.refundedAmountMinor === 0
    ) {
      await db.verificationTicket.update({
        where: { id: payment.purposeReferenceId },
        data: { paymentStatus: "paid" },
      });
      await maybeRestoreVerificationPayables(db, payment.purposeReferenceId);
    } else {
      await db.verificationTicket.update({
        where: { id: payment.purposeReferenceId },
        data: {
          paymentStatus: terminalLoss ? "dispute_lost" : "disputed",
          status: "financial_hold",
        },
      });
      await applyVerificationFinancialHold(db, {
        ticketId: payment.purposeReferenceId,
        reasonKey: `${terminalLoss ? "dispute-loss" : "dispute-hold"}:${data.dispute_id}`,
        reasonText: `Dodo payment dispute ${data.dispute_id} is ${data.dispute_status}.`,
        terminalLoss,
      });
    }
  }
}

app.http("billing-plan-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "billing/plans",
  handler: async (request) => {
    try {
      const url = new URL(request.url);
      const audience = PlanAudience.parse(url.searchParams.get("audience") ?? "candidate");
      const plans = await getPrisma().planDefinition.findMany({
        where: { audience, state: { in: ["enabled", "coming_soon"] } },
        include: { versions: { orderBy: { version: "desc" } } },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });
      const publicPlans = plans.flatMap((plan) => {
        const newest = plan.versions[0];
        const version =
          plan.state === "enabled"
            ? (plan.versions.find(
                (candidate) =>
                  Boolean(candidate.purchasableAt) &&
                  !candidate.retiredAt &&
                  (candidate.billingMode === "free" ||
                    (candidate.provider === "dodo" &&
                      candidate.providerSyncStatus === "synced" &&
                      Boolean(candidate.externalProductId))),
              ) ?? newest)
            : newest;
        if (!version) return [];
        const providerReady =
          version.billingMode === "free" ||
          (version.provider === "dodo" &&
            version.providerSyncStatus === "synced" &&
            Boolean(version.externalProductId));
        const purchasable =
          plan.state === "enabled" &&
          providerReady &&
          Boolean(version.purchasableAt) &&
          !version.retiredAt;
        return [
          {
            id: plan.id,
            key: plan.key,
            audience: plan.audience,
            displayName: plan.displayName,
            description: plan.description,
            state: plan.state,
            isDefault: plan.isDefault,
            version: {
              id: version.id,
              version: version.version,
              billingMode: version.billingMode,
              amountMinor: version.amountMinor,
              currency: version.currency,
              intervalUnit: version.intervalUnit,
              intervalCount: version.intervalCount,
              trialPeriodDays: version.trialPeriodDays,
              accessDurationDays: version.accessDurationDays,
              entitlements: JSON.parse(version.entitlementsText) as unknown,
            },
            purchasable,
          },
        ];
      });
      return success(publicPlans);
    } catch (error) {
      return toError(error);
    }
  },
});

const Checkout = z.object({
  planVersionId: z.string().min(1),
  discountCode: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .transform((value) => value.toUpperCase())
    .optional(),
});

app.http("billing-checkout", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "billing/checkout",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      const body = await parseBody(request, Checkout);
      const prisma = getPrisma();
      const [identity, version] = await Promise.all([
        prisma.identity.findUniqueOrThrow({ where: { id: session.identityId } }),
        prisma.planVersion.findUniqueOrThrow({
          where: { id: body.planVersionId },
          include: { plan: true },
        }),
      ]);
      if (version.plan.state !== "enabled" || version.retiredAt || !version.purchasableAt)
        throw new Error("plan_not_purchasable");
      if (version.billingMode === "free") throw new Error("free_plan_has_no_checkout");
      if (
        version.provider !== "dodo" ||
        version.providerSyncStatus !== "synced" ||
        !version.externalProductId
      )
        throw new Error("plan_provider_not_ready");
      if (identity.persona && version.plan.audience !== identity.persona)
        throw new Error("plan_audience_mismatch");

      let coupon: Awaited<ReturnType<typeof prisma.couponDefinition.findUnique>> = null;
      let reservationId: string | undefined;
      if (body.discountCode) {
        coupon = await prisma.couponDefinition.findUnique({ where: { code: body.discountCode } });
        const now = new Date();
        if (
          !coupon?.enabled ||
          coupon.providerSyncStatus !== "synced" ||
          !coupon.providerDiscountId
        )
          throw new Error("coupon_not_available");
        if (coupon.audience !== version.plan.audience) throw new Error("coupon_audience_mismatch");
        if (coupon.planId && coupon.planId !== version.planId)
          throw new Error("coupon_plan_mismatch");
        if (coupon.planVersionId && coupon.planVersionId !== version.id)
          throw new Error("coupon_plan_version_mismatch");
        if (coupon.validFrom && coupon.validFrom > now) throw new Error("coupon_not_started");
        if (coupon.validUntil && coupon.validUntil <= now) throw new Error("coupon_expired");
        if (coupon.maxRedemptions !== null && coupon.redemptionCount >= coupon.maxRedemptions)
          throw new Error("coupon_exhausted");
        const used = await prisma.couponRedemption.count({
          where: { couponId: coupon.id, identityId: identity.id },
        });
        if (used >= coupon.perIdentityLimit) throw new Error("coupon_identity_limit_reached");
        const reservations = await prisma.couponReservation.findMany({
          where: {
            couponId: coupon.id,
            identityId: identity.id,
            status: "reserved",
            expiresAt: { gt: now },
          },
          select: { slot: true },
        });
        const occupied = new Set(reservations.map((reservation) => reservation.slot));
        let slot: number | undefined;
        for (let candidate = used + 1; candidate <= coupon.perIdentityLimit; candidate += 1) {
          if (!occupied.has(candidate)) {
            slot = candidate;
            break;
          }
        }
        if (!slot) throw new Error("coupon_identity_checkout_already_reserved");
        const reservationKey = `${coupon.id}:${identity.id}:${slot}`;
        const reservation = await prisma.couponReservation.upsert({
          where: { reservationKey },
          update: {
            planVersionId: version.id,
            status: "reserved",
            checkoutSessionId: null,
            expiresAt: new Date(now.getTime() + 30 * 60_000),
          },
          create: {
            couponId: coupon.id,
            identityId: identity.id,
            slot,
            reservationKey,
            planVersionId: version.id,
            status: "reserved",
            expiresAt: new Date(now.getTime() + 30 * 60_000),
          },
        });
        reservationId = reservation.id;
      }

      try {
        const provider = await dodo();
        const result = await provider.createCheckout({
          productId: version.externalProductId,
          customerEmail: identity.displayEmail,
          ...(identity.displayName ? { customerName: identity.displayName } : {}),
          returnUrl: `${getEnv("APP_ORIGIN")}/billing?checkout=returned`,
          metadata: {
            identityId: identity.id,
            planVersionId: version.id,
            purpose: "plan",
            ...(coupon ? { couponId: coupon.id } : {}),
            ...(reservationId ? { couponReservationId: reservationId } : {}),
          },
          ...(coupon ? { discountCodes: [coupon.code] } : {}),
          allowDiscountCode: false,
        });
        if (reservationId)
          await prisma.couponReservation.update({
            where: { id: reservationId },
            data: { checkoutSessionId: result.sessionId },
          });
        return success(result, 201);
      } catch (cause) {
        if (reservationId)
          await prisma.couponReservation.updateMany({
            where: { id: reservationId, status: "reserved" },
            data: { status: "released" },
          });
        throw cause;
      }
    } catch (error) {
      return toError(error);
    }
  },
});

app.http("dodo-webhook", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "billing/dodo/webhook",
  handler: async (request) => {
    const prisma = getPrisma();
    let receiptId: string | undefined;
    try {
      const raw = await request.text();
      const headers = Object.fromEntries(request.headers.entries());
      const provider = await dodo();
      const event = WebhookEnvelope.parse(provider.verifyWebhook(raw, headers));
      const externalEventId = z.string().min(1).parse(headers["webhook-id"]);
      const payloadHash = createHash("sha256").update(raw).digest("hex");
      const receipt = await prisma.webhookReceipt.upsert({
        where: { provider_externalEventId: { provider: "dodo", externalEventId } },
        update: {},
        create: {
          provider: "dodo",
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

      const staleProcessingBefore = new Date(Date.now() - 5 * 60_000);
      const claimed = await prisma.webhookReceipt.updateMany({
        where: {
          id: receipt.id,
          OR: [
            { status: { in: ["pending", "failed"] } },
            { status: "processing", processingStartedAt: { lt: staleProcessingBefore } },
          ],
        },
        data: { status: "processing", processingStartedAt: new Date(), lastError: null },
      });
      if (claimed.count !== 1) return success({ received: true, processing: true });

      await prisma.$transaction(async (tx) => {
        if (event.type.startsWith("payment."))
          await processPaymentEvent(
            tx as ReturnType<typeof getPrisma>,
            event.type,
            event.timestamp,
            event.data,
          );
        else if (event.type.startsWith("subscription."))
          await processSubscriptionEvent(
            tx as ReturnType<typeof getPrisma>,
            event.type,
            event.timestamp,
            event.data,
          );
        else if (event.type.startsWith("refund."))
          await processRefundEvent(tx as ReturnType<typeof getPrisma>, event.timestamp, event.data);
        else if (event.type.startsWith("dispute."))
          await processDisputeEvent(
            tx as ReturnType<typeof getPrisma>,
            event.type,
            event.timestamp,
            event.data,
          );
        // payout.* from Dodo's public webhooks are merchant-settlement events.
        // They must never be interpreted as verifier Distribution transfers.
        await tx.webhookReceipt.update({
          where: { id: receipt.id },
          data: { status: "processed", processedAt: new Date(), lastError: null },
        });
      });
      return success({ received: true });
    } catch (error) {
      if (receiptId) {
        try {
          await prisma.webhookReceipt.update({
            where: { id: receiptId },
            data: {
              status: "failed",
              lastError:
                error instanceof Error ? error.message.slice(0, 1200) : "unknown_webhook_error",
            },
          });
        } catch {
          // Preserve the original webhook error; Dodo will retry non-2xx delivery.
        }
      }
      return toError(error);
    }
  },
});
