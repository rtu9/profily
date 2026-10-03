import { z } from "zod";

export const PlanAudienceSchema = z.enum(["candidate", "recruiter"]);
export type PlanAudience = z.infer<typeof PlanAudienceSchema>;

export const BillingModeSchema = z.enum(["free", "recurring", "one_time"]);
export type BillingMode = z.infer<typeof BillingModeSchema>;

export const BillingIntervalSchema = z.enum(["Day", "Week", "Month", "Year"]);
export type BillingInterval = z.infer<typeof BillingIntervalSchema>;

export const QueueModeSchema = z.enum(["shared", "personal"]);
export type QueueMode = z.infer<typeof QueueModeSchema>;

export const SubjectiveAnswerModeSchema = z.enum(["generic", "profile_specific"]);
export type SubjectiveAnswerMode = z.infer<typeof SubjectiveAnswerModeSchema>;

export const PlanEntitlementsSchema = z.object({
  queueMode: QueueModeSchema.optional(),
  subjectiveAnswerMode: SubjectiveAnswerModeSchema.optional(),
  applicationCapPerCycle: z.number().int().positive().nullable().optional(),
  recruiterSearchAccess: z.boolean().optional(),
  recruiterContactAccess: z.boolean().optional(),
  recruiterExportAccess: z.boolean().optional(),
  custom: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .default({}),
});
export type PlanEntitlements = z.infer<typeof PlanEntitlementsSchema>;

export const PlanVersionInputSchema = z
  .object({
    billingMode: BillingModeSchema,
    amountMinor: z.number().int().nonnegative(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((value) => value.toUpperCase()),
    interval: BillingIntervalSchema.nullable().default(null),
    intervalCount: z.number().int().positive().max(365).nullable().default(null),
    trialPeriodDays: z.number().int().nonnegative().max(3650).default(0),
    accessDurationDays: z.number().int().positive().max(36500).nullable().default(null),
    entitlements: PlanEntitlementsSchema,
  })
  .superRefine((value, ctx) => {
    if (value.billingMode === "free" && value.amountMinor !== 0)
      ctx.addIssue({ code: "custom", message: "Free plans must have a zero amount" });
    if (value.billingMode === "recurring" && (!value.interval || !value.intervalCount))
      ctx.addIssue({
        code: "custom",
        message: "Recurring plans require a billing interval and count",
      });
    if (value.billingMode !== "recurring" && (value.interval || value.intervalCount))
      ctx.addIssue({
        code: "custom",
        message: "Only recurring plans may define a billing interval",
      });
    if (value.billingMode === "recurring" && value.accessDurationDays !== null)
      ctx.addIssue({
        code: "custom",
        message: "Recurring access duration comes from the subscription period",
      });
    if (value.billingMode === "free" && value.accessDurationDays !== null)
      ctx.addIssue({
        code: "custom",
        message: "Free fallback plans do not use a one-time access duration",
      });
  });
export type PlanVersionInput = z.infer<typeof PlanVersionInputSchema>;

export const CommissionPolicyBaseSchema = z.object({
  percentageBps: z.number().int().min(0).max(10000).default(0),
  fixedMinor: z.number().int().nonnegative().default(0),
  minimumMinor: z.number().int().nonnegative().nullable().default(null),
  maximumMinor: z.number().int().nonnegative().nullable().default(null),
});

export const CommissionPolicySchema = CommissionPolicyBaseSchema.superRefine((value, ctx) => {
  if (
    value.minimumMinor !== null &&
    value.maximumMinor !== null &&
    value.minimumMinor > value.maximumMinor
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Minimum commission cannot exceed maximum commission",
    });
  }
});
export type CommissionPolicy = z.infer<typeof CommissionPolicySchema>;

export interface VerificationQuoteInput {
  unitPriceMinor: number;
  quantity: number;
  currency: string;
  commission: CommissionPolicy;
}

export interface VerificationQuoteBreakdown {
  unitPriceMinor: number;
  quantity: number;
  currency: string;
  verifierSubtotalMinor: number;
  percentageCommissionMinor: number;
  fixedCommissionMinor: number;
  platformCommissionMinor: number;
  verifierPayableMinor: number;
  totalBeforeTaxMinor: number;
}

export function allocateMinorUnits(totalMinor: number, quantity: number): number[] {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0) throw new Error("invalid_total_minor");
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("invalid_quantity");
  const base = Math.floor(totalMinor / quantity);
  const remainder = totalMinor % quantity;
  return Array.from({ length: quantity }, (_, index) => base + (index < remainder ? 1 : 0));
}

export interface VerificationQuoteItemBreakdown {
  baseAmountMinor: number;
  commissionAmountMinor: number;
  verifierPayableMinor: number;
  totalBeforeTaxMinor: number;
}

export function splitVerificationQuote(
  quote: VerificationQuoteBreakdown,
): VerificationQuoteItemBreakdown[] {
  const commissions = allocateMinorUnits(quote.platformCommissionMinor, quote.quantity);
  return commissions.map((commissionAmountMinor) => ({
    baseAmountMinor: quote.unitPriceMinor,
    commissionAmountMinor,
    verifierPayableMinor: quote.unitPriceMinor,
    totalBeforeTaxMinor: quote.unitPriceMinor + commissionAmountMinor,
  }));
}

/**
 * All money is integer minor units. Commission is a markup on top of the
 * verifier subtotal; provider tax is calculated later by the payment provider at checkout.
 */
export function calculateVerificationQuote(
  input: VerificationQuoteInput,
): VerificationQuoteBreakdown {
  if (!Number.isSafeInteger(input.unitPriceMinor) || input.unitPriceMinor < 0)
    throw new Error("invalid_unit_price");
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1)
    throw new Error("invalid_quantity");
  const commission = CommissionPolicySchema.parse(input.commission);
  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("invalid_currency");

  const verifierSubtotalMinor = input.unitPriceMinor * input.quantity;
  if (!Number.isSafeInteger(verifierSubtotalMinor)) throw new Error("amount_overflow");
  const percentageCommissionMinor = Math.round(
    (verifierSubtotalMinor * commission.percentageBps) / 10_000,
  );
  const fixedCommissionMinor = commission.fixedMinor;
  let platformCommissionMinor = percentageCommissionMinor + fixedCommissionMinor;
  if (commission.minimumMinor !== null)
    platformCommissionMinor = Math.max(platformCommissionMinor, commission.minimumMinor);
  if (commission.maximumMinor !== null)
    platformCommissionMinor = Math.min(platformCommissionMinor, commission.maximumMinor);
  const totalBeforeTaxMinor = verifierSubtotalMinor + platformCommissionMinor;
  if (!Number.isSafeInteger(totalBeforeTaxMinor)) throw new Error("amount_overflow");

  return {
    unitPriceMinor: input.unitPriceMinor,
    quantity: input.quantity,
    currency,
    verifierSubtotalMinor,
    percentageCommissionMinor,
    fixedCommissionMinor,
    platformCommissionMinor,
    verifierPayableMinor: verifierSubtotalMinor,
    totalBeforeTaxMinor,
  };
}

/**
 * Adds an owner-configured billing period in UTC. Month/year arithmetic clamps
 * end-of-month dates instead of allowing JavaScript to overflow into a later
 * month (for example, Jan 31 + 1 month becomes Feb 28/29).
 */
export function addBillingPeriod(start: Date, interval: BillingInterval, count: number): Date {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("invalid_interval_count");
  const result = new Date(start.getTime());
  if (Number.isNaN(result.getTime())) throw new Error("invalid_start_date");
  if (interval === "Day") {
    result.setUTCDate(result.getUTCDate() + count);
    return result;
  }
  if (interval === "Week") {
    result.setUTCDate(result.getUTCDate() + count * 7);
    return result;
  }

  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  const months = interval === "Year" ? count * 12 : count;
  result.setUTCMonth(result.getUTCMonth() + months);
  const targetYear = result.getUTCFullYear();
  const targetMonth = result.getUTCMonth();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}
