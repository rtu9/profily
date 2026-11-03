import { detectUnresolvedPlaceholders } from "../outreach";

export type SendState =
  | "pending"
  | "sending"
  | "accepted_by_gmail"
  | "uncertain"
  | "rejected"
  | "suppressed";

export interface PreDispatchValidationInput {
  automationEnabled?: boolean;
  isExplicitReviewedSend?: boolean;
  gmailConnected: boolean;
  draft: {
    id: string;
    subject: string;
    bodyText: string;
    status: string;
  };
  contact: {
    id: string;
    email: string;
    domain?: string | null;
    evidenceExcerpt?: string | null;
    evidenceUrl?: string | null;
  } | null;
  suppressions: Array<{ email?: string | null; domain?: string | null }>;
  priorSendStates?: SendState[];
}

export interface PreDispatchValidationResult {
  valid: boolean;
  rejectionReason?: string;
  rejectionCode?:
    | "not_connected"
    | "automation_disabled"
    | "missing_contact"
    | "missing_evidence"
    | "email_not_in_source"
    | "unresolved_placeholders"
    | "suppressed"
    | "already_sent"
    | "uncertain_dispatch_blocked"
    | "in_flight";
}

/**
 * Enforces pre-dispatch invariants immediately before dispatching an email:
 * 1. Active connected Gmail account
 * 2. Automation enabled or explicit reviewed dispatch
 * 3. Verified recipient contact with source URL and verbatim excerpt
 * 4. Recipient email appears in verbatim source excerpt
 * 5. Zero unresolved placeholders in subject or body
 * 6. Neither recipient email nor domain is on tenant suppression list
 * 7. Draft is not already accepted, in-flight, or in uncertain timeout state
 */
export function validatePreDispatch(
  input: PreDispatchValidationInput,
): PreDispatchValidationResult {
  // 1. Gmail connection check
  if (!input.gmailConnected) {
    return {
      valid: false,
      rejectionCode: "not_connected",
      rejectionReason: "Gmail account is not connected",
    };
  }

  // 2. Automation / reviewed send check
  if (!input.automationEnabled && !input.isExplicitReviewedSend) {
    return {
      valid: false,
      rejectionCode: "automation_disabled",
      rejectionReason: "Automation is paused and send was not explicitly authorized",
    };
  }

  // 3. Contact existence
  if (!input.contact || !input.contact.email) {
    return {
      valid: false,
      rejectionCode: "missing_contact",
      rejectionReason: "Draft has no associated recipient contact",
    };
  }

  // 4. Contact evidence check
  if (!input.contact.evidenceUrl?.trim() || !input.contact.evidenceExcerpt?.trim()) {
    return {
      valid: false,
      rejectionCode: "missing_evidence",
      rejectionReason: "Recipient contact lacks verified source evidence",
    };
  }

  // 5. Contact email verbatim in evidence check
  const normalizedEmail = input.contact.email.toLowerCase().trim();
  if (!input.contact.evidenceExcerpt.toLowerCase().includes(normalizedEmail)) {
    return {
      valid: false,
      rejectionCode: "email_not_in_source",
      rejectionReason: `Recipient email ${input.contact.email} is not verified by verbatim source excerpt`,
    };
  }

  // 6. Unresolved placeholders check
  const placeholders = detectUnresolvedPlaceholders(
    `${input.draft.subject}\n${input.draft.bodyText}`,
  );
  if (placeholders.length > 0) {
    return {
      valid: false,
      rejectionCode: "unresolved_placeholders",
      rejectionReason: `Draft contains unresolved placeholders: ${placeholders.join(", ")}`,
    };
  }

  // 7. Suppression list check
  const recipientDomain =
    input.contact.domain?.toLowerCase().trim() || normalizedEmail.split("@")[1];
  for (const s of input.suppressions) {
    if (s.email && s.email.toLowerCase().trim() === normalizedEmail) {
      return {
        valid: false,
        rejectionCode: "suppressed",
        rejectionReason: `Recipient ${input.contact.email} is on suppression list`,
      };
    }
    if (s.domain && recipientDomain && s.domain.toLowerCase().trim() === recipientDomain) {
      return {
        valid: false,
        rejectionCode: "suppressed",
        rejectionReason: `Recipient domain @${recipientDomain} is on suppression list`,
      };
    }
  }

  // 8. Prior send states check
  if (input.priorSendStates && input.priorSendStates.length > 0) {
    if (input.priorSendStates.includes("accepted_by_gmail")) {
      return {
        valid: false,
        rejectionCode: "already_sent",
        rejectionReason: "This draft has already been accepted by Gmail",
      };
    }
    if (input.priorSendStates.includes("uncertain")) {
      return {
        valid: false,
        rejectionCode: "uncertain_dispatch_blocked",
        rejectionReason:
          "A previous dispatch attempt timed out with uncertain status. Please inspect your Gmail Sent mailbox before attempting a resend.",
      };
    }
    if (input.priorSendStates.includes("sending")) {
      return {
        valid: false,
        rejectionCode: "in_flight",
        rejectionReason: "A dispatch is currently in flight for this draft",
      };
    }
  }

  return { valid: true };
}

/**
 * Checks if a draft in a given send ledger state is eligible for a new dispatch attempt.
 */
export function isEligibleForDispatch(state?: SendState | null): boolean {
  if (!state) return true;
  switch (state) {
    case "accepted_by_gmail":
    case "sending":
    case "uncertain":
    case "suppressed":
      return false;
    case "pending":
    case "rejected":
      return true;
    default:
      return false;
  }
}
