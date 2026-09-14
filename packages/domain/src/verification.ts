import type { VerificationTicketStatus } from "./types";

const transitions: Record<VerificationTicketStatus, VerificationTicketStatus[]> = {
  draft: ["payment_unavailable", "awaiting_payment", "awaiting_consent", "cancelled"],
  payment_unavailable: ["draft", "cancelled"],
  awaiting_payment: ["awaiting_consent", "cancelled", "refund_pending"],
  awaiting_consent: ["assigned", "cancelled", "refund_pending"],
  assigned: ["in_review", "cancelled", "refund_pending"],
  in_review: [
    "needs_information",
    "completed_verified",
    "completed_discrepancy",
    "completed_unable",
    "refund_pending",
  ],
  needs_information: ["in_review", "completed_unable", "refund_pending", "cancelled"],
  completed_verified: [],
  completed_discrepancy: [],
  completed_unable: [],
  cancelled: ["refund_pending"],
  refund_pending: ["refunded"],
  refunded: [],
};

export function canTransitionVerificationTicket(
  from: VerificationTicketStatus,
  to: VerificationTicketStatus,
): boolean {
  return transitions[from].includes(to);
}

export function assertVerificationTransition(
  from: VerificationTicketStatus,
  to: VerificationTicketStatus,
): void {
  if (!canTransitionVerificationTicket(from, to)) {
    throw new Error(`Invalid verification ticket transition: ${from} -> ${to}`);
  }
}

export interface ClaimAttestationVersion {
  fieldKey: string;
  valueHash: string;
  verifiedAt: Date;
  freshnessDays: number;
}

export function isAttestationCurrent(
  attestation: ClaimAttestationVersion,
  currentValueHash: string,
  now = new Date(),
): boolean {
  if (attestation.valueHash !== currentValueHash) return false;
  const ageMs = now.getTime() - attestation.verifiedAt.getTime();
  return ageMs <= attestation.freshnessDays * 86_400_000;
}
