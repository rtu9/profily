import { getDatabase, OutreachRepository } from "@app/db";
import { z } from "zod";
import {
  computeContentHash,
  decryptSecret,
  formatRfc2822Message,
  generateSendIdempotencyKey,
  refreshGmailAccessToken,
} from "@app/integrations";
import { validatePreDispatch } from "@app/domain";
import { fail, getEnv } from "@app/shared";
import { requireSession } from "../auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { json, parseBody, success, toError } from "../http.js";
import { gmailSender } from "../runtime.js";

async function getOwnerSendLimit(database: ReturnType<typeof getDatabase>): Promise<number> {
  const row = await database.appSetting.findUnique({
    where: { key: "outreach.free_tier.daily_sends_limit" },
  });
  const limit = row && /^\d+$/.test(row.valueText) ? Number(row.valueText) : NaN;
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error("invalid_daily_sends_limit_setting");
  }
  return limit;
}

async function getOwnerResearchLimit(database: ReturnType<typeof getDatabase>): Promise<number> {
  const row = await database.appSetting.findUnique({
    where: { key: "outreach.free_tier.daily_research_sessions_limit" },
  });
  const limit = row && /^\d+$/.test(row.valueText) ? Number(row.valueText) : NaN;
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error("invalid_daily_research_sessions_limit_setting");
  }
  return limit;
}

/**
 * POST /api/me/outreach/drafts/:id/send
 * Dispatches an individual reviewed draft through the authenticated user's Gmail connection.
 * Strictly enforces pre-dispatch invariants, atomic quota reservation, and honest state machine.
 */
export async function sendDraftHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const draftId = request.params.id;
    if (!draftId) {
      return json(400, fail("missing_draft_id", "Draft ID is required"));
    }

    const database = getDatabase();
    const outreachRepo = new OutreachRepository();

    if (await outreachRepo.getEmergencyStop()) {
      return json(409, fail("emergency_stop_active", "Outreach is paused by the owner."));
    }

    // 1. Fetch draft with tenant isolation
    const draft = await outreachRepo.getDraft(session.identityId, draftId);
    if (!draft) {
      return json(404, fail("draft_not_found", "Draft not found or unauthorized"));
    }

    // 2. Fetch user context & timezone
    const promptRow = await database.userPromptContext.findUnique({
      where: { identityId: session.identityId },
    });
    const timezone = promptRow?.timezone ?? "UTC";

    // 3. Fetch current Gmail connection
    const gmailConnection = await database.gmailConnection.findFirst({
      where: { identityId: session.identityId },
    });

    // 4. Fetch suppressions & prior send states for this draft
    const suppressions = await outreachRepo.listSuppressions(session.identityId);
    const priorEntries = await outreachRepo.getSendLedgerForDraft(session.identityId, draftId);
    const priorSendStates = priorEntries.map((e: any) => e.status);

    // 5. Pre-dispatch validation
    const validation = validatePreDispatch({
      gmailConnected: Boolean(gmailConnection && gmailConnection.status === "connected"),
      automationEnabled: promptRow?.automationEnabled ?? false,
      isExplicitReviewedSend: true, // Direct user action on reviewed draft
      draft: {
        id: draft.id,
        subject: draft.subject,
        bodyText: draft.bodyText,
        status: draft.status,
      },
      contact: draft.contact,
      suppressions: suppressions.map((s: any) => ({ email: s.email, domain: s.domain })),
      priorSendStates,
    });

    if (!validation.valid) {
      // A blocked request must never rewrite an earlier accepted or uncertain send.
      return json(
        400,
        fail(
          validation.rejectionCode || "pre_dispatch_failed",
          validation.rejectionReason || "Pre-dispatch check failed",
        ),
      );
    }

    // 6. Enforce daily send quota
    const sendLimit = await getOwnerSendLimit(database);
    // Prepare before reserving: a credential or formatting failure has not
    // contacted Gmail and must not leave an in-flight send reservation.
    const refreshToken = decryptSecret(
      gmailConnection!.encryptedRefreshToken,
      getEnv("DATA_ENCRYPTION_KEY"),
      session.identityId,
    );
    const { accessToken } = await refreshGmailAccessToken({
      clientId: getEnv("GOOGLE_CLIENT_ID"),
      clientSecret: getEnv("GOOGLE_CLIENT_SECRET"),
      refreshToken,
    });
    const rawMessage = formatRfc2822Message({
      from: gmailConnection!.email,
      to: draft.contact!.email,
      subject: draft.subject,
      textBody: draft.bodyText,
    });

    // 7. Reserve quota and the idempotency key in one transaction.
    const contentHash = computeContentHash(draft.subject, draft.bodyText);
    const idempotencyKey = generateSendIdempotencyKey(session.identityId, draftId, contentHash);
    let ledgerEntry: { id: string };
    try {
      ledgerEntry = await outreachRepo.reserveSendWithinQuota(session.identityId, {
        draftId,
        recipientEmail: draft.contact!.email,
        subject: draft.subject,
        contentHash,
        idempotencyKey,
        timezone,
        dailyLimit: sendLimit,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "emergency_stop_active") {
        return json(409, fail("emergency_stop_active", "Outreach is paused by the owner."));
      }
      if (error instanceof Error && error.message === "daily_send_quota_exceeded") {
        return json(
          429,
          fail("daily_send_quota_exceeded", `Daily limit of ${sendLimit} sends reached.`),
        );
      }
      if (error instanceof Error && error.message === "send_already_reserved") {
        return json(
          409,
          fail("send_already_reserved", "A send attempt already exists for this draft."),
        );
      }
      if (error instanceof Error && error.message === "recipient_already_contacted_or_uncertain") {
        return json(
          409,
          fail(
            "recipient_already_contacted_or_uncertain",
            "This recipient has an accepted, uncertain, or in-progress send. Review the send history before creating new outreach.",
          ),
        );
      }
      throw error;
    }

    // 8. Execute send through Gmail API port
    try {
      const { messageId } = await gmailSender().send({ accessToken, rawMessage });

      // Accepted by Gmail! Update ledger & draft status
      await outreachRepo.updateSendLedgerStatus(
        ledgerEntry.id,
        session.identityId,
        "accepted_by_gmail",
        {
          gmailMessageId: messageId,
        },
      );

      return success({
        ledgerId: ledgerEntry.id,
        status: "accepted_by_gmail",
        gmailMessageId: messageId,
        recipientEmail: draft.contact!.email,
        subject: draft.subject,
        acceptedAt: new Date().toISOString(),
      });
    } catch {
      // A transport failure or malformed provider response can occur after Gmail
      // accepted the message. Preserve the reservation and block blind retries.
      try {
        await outreachRepo.updateSendLedgerStatus(ledgerEntry.id, session.identityId, "uncertain", {
          errorMessage: "Gmail dispatch status is uncertain.",
        });
      } catch {
        // If Gmail was accepted but its database ACK became ambiguous,
        // do not downgrade that accepted ledger row, resend or release quota.
        // The reserved row remains a barrier until operator reconciliation.
      }
      return json(
        502,
        fail(
          "dispatch_uncertain",
          "Dispatch status is uncertain. Do not retry blindly; verify in Gmail Sent before repeating.",
        ),
      );
    }
  } catch (err) {
    return toError(err);
  }
}

/**
 * GET /api/me/outreach/ledger
 * Returns tenant's durable send history from the send ledger.
 */
export async function sendLedgerHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const outreachRepo = new OutreachRepository();
    const ledger = await outreachRepo.listSendLedger(session.identityId);

    return success({
      ledger: ledger.map((e: any) => ({
        id: e.id,
        draftId: e.draftId,
        recipientEmail: e.recipientEmail,
        subjectHash: e.subjectHash,
        gmailMessageId: e.gmailMessageId,
        status: e.status,
        errorMessage: e.errorMessage,
        attemptCount: e.attemptCount,
        lastAttemptAt: e.lastAttemptAt,
        createdAt: e.createdAt,
      })),
    });
  } catch (err) {
    return toError(err);
  }
}

/**
 * GET /api/me/outreach/quota
 * Returns current tenant's today quota usage and limits.
 */
export async function quotaHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const database = getDatabase();
    const outreachRepo = new OutreachRepository();

    const promptRow = await database.userPromptContext.findUnique({
      where: { identityId: session.identityId },
    });
    const timezone = promptRow?.timezone ?? "UTC";

    const [sendLimit, researchLimit, sendsCount, researchSessionsCount] = await Promise.all([
      getOwnerSendLimit(database),
      getOwnerResearchLimit(database),
      outreachRepo.getTodaySendsCount(session.identityId, timezone),
      outreachRepo.getTodayResearchSessionsCount(session.identityId, timezone),
    ]);

    return success({
      sends: {
        used: sendsCount,
        limit: sendLimit,
        remaining: Math.max(0, sendLimit - sendsCount),
      },
      researchSessions: {
        used: researchSessionsCount,
        limit: researchLimit,
        remaining: Math.max(0, researchLimit - researchSessionsCount),
      },
      timezone,
    });
  } catch (err) {
    return toError(err);
  }
}

const ConfirmSendBody = z.object({
  confirmed: z.literal(true),
  gmailMessageId: z.string().regex(/^[A-Za-z0-9_-]{6,128}$/),
});

/**
 * POST /api/me/outreach/ledger/{id}/confirm
 * User attests a specific Gmail Sent receipt for their own uncertain attempt.
 * Never turns a rejection into a retry, or reads Gmail with forbidden scopes.
 */
export async function confirmUncertainSendHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const id = request.params.id;
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) {
      return json(400, fail("invalid_ledger_id", "A valid ledger entry is required."));
    }
    const data = await parseBody(request, ConfirmSendBody);
    const repo = new OutreachRepository();
    try {
      const entry = await repo.confirmUncertainGmailSend(
        session.identityId, id, data.gmailMessageId,
      );
      return success({
        ledgerId: entry.id, status: entry.status, evidence: "manual_user_attestation",
      });
    } catch (error) {
      if (error instanceof Error && (
        error.message === "send_reconciliation_unavailable" ||
        error.message === "gmail_message_id_already_attested"
      )) {
        return json(409, fail(
          error.message, "This attempt cannot be confirmed; check your own send history.",
        ));
      }
      throw error;
    }
  } catch (error) {
    return toError(error);
  }
}

// Route registrations in Azure Functions
app.http("sendDraft", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/outreach/drafts/{id}/send",
  handler: sendDraftHandler,
});

app.http("confirmUncertainSend", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/outreach/ledger/{id}/confirm",
  handler: confirmUncertainSendHandler,
});

app.http("sendLedger", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/outreach/ledger",
  handler: sendLedgerHandler,
});

app.http("outreachQuota", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/outreach/quota",
  handler: quotaHandler,
});
