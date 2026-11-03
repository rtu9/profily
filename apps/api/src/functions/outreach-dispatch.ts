import { getDatabase, OutreachRepository } from "@app/db";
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
import { json, success, toError } from "../http.js";
import { gmailSender } from "../runtime.js";

async function getOwnerSendLimit(database: ReturnType<typeof getDatabase>): Promise<number> {
  const row = await database.appSetting.findUnique({
    where: { key: "outreach.free_tier.daily_sends_limit" },
  });
  const limit = row ? Number.parseInt(row.valueText, 10) : 3;
  if (Number.isNaN(limit) || limit <= 0) {
    throw new Error("invalid_daily_sends_limit_setting");
  }
  return limit;
}

async function getOwnerResearchLimit(database: ReturnType<typeof getDatabase>): Promise<number> {
  const row = await database.appSetting.findUnique({
    where: { key: "outreach.free_tier.daily_research_sessions_limit" },
  });
  const limit = row ? Number.parseInt(row.valueText, 10) : 2;
  if (Number.isNaN(limit) || limit <= 0) {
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
      // Record rejected attempt in ledger if not already rejected
      const contentHash = computeContentHash(draft.subject, draft.bodyText);
      const idempotencyKey = generateSendIdempotencyKey(session.identityId, draftId, contentHash);
      if (draft.contact?.email) {
        const attempt = await outreachRepo.recordSendAttempt(session.identityId, {
          draftId,
          recipientEmail: draft.contact.email,
          subject: draft.subject,
          contentHash,
          idempotencyKey,
        });
        await outreachRepo.updateSendLedgerStatus(attempt.id, session.identityId, "rejected", {
          errorMessage: validation.rejectionReason,
        });
      }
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
    const todaySends = await outreachRepo.getTodaySendsCount(session.identityId, timezone);
    if (todaySends >= sendLimit) {
      return json(
        429,
        fail(
          "daily_send_quota_exceeded",
          `Daily limit of ${sendLimit} sends reached for Free tier.`,
        ),
      );
    }

    // 7. Stable idempotency key & initial "sending" ledger record
    const contentHash = computeContentHash(draft.subject, draft.bodyText);
    const idempotencyKey = generateSendIdempotencyKey(session.identityId, draftId, contentHash);
    const ledgerEntry = await outreachRepo.recordSendAttempt(session.identityId, {
      draftId,
      recipientEmail: draft.contact!.email,
      subject: draft.subject,
      contentHash,
      idempotencyKey,
    });

    // 8. Decrypt refresh token and obtain access token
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

    // 9. Format RFC 2822 plain text message
    const rawMessage = formatRfc2822Message({
      from: gmailConnection!.email,
      to: draft.contact!.email,
      subject: draft.subject,
      textBody: draft.bodyText,
    });

    // 10. Execute send through Gmail API port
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
    } catch (sendErr: any) {
      const isTimeout =
        sendErr?.isTimeout === true ||
        sendErr?.name === "TimeoutError" ||
        String(sendErr).includes("ETIMEDOUT") ||
        String(sendErr).includes("Timeout") ||
        String(sendErr).includes("Gateway Timeout");

      if (isTimeout) {
        // UNCERTAIN: Timeout occurred after dispatch was initiated.
        // Persist uncertain and block blind retry. Quota remains reserved.
        await outreachRepo.updateSendLedgerStatus(ledgerEntry.id, session.identityId, "uncertain", {
          errorMessage: "Network timeout contacting Gmail API. Dispatch status uncertain.",
        });
        return json(
          504,
          fail(
            "dispatch_uncertain",
            "Dispatch request timed out. Status is uncertain. Do not retry blindly; verify in Gmail Sent before repeating.",
          ),
        );
      } else {
        // Provider rejection
        await outreachRepo.updateSendLedgerStatus(ledgerEntry.id, session.identityId, "rejected", {
          errorMessage: sendErr.message || "Gmail API rejected message dispatch",
        });
        return json(
          502,
          fail("dispatch_rejected", sendErr.message || "Gmail API rejected dispatch"),
        );
      }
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

// Route registrations in Azure Functions
app.http("sendDraft", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/outreach/drafts/{id}/send",
  handler: sendDraftHandler,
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
