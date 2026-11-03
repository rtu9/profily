import { createHash } from "node:crypto";
import { normalizeEmail, normalizePhone } from "@app/domain";
import { getDatabase } from "./connection";

export class IdentityRepository {
  async findByGoogleSubject(googleSubject: string) {
    return getDatabase().identity.findUnique({ where: { googleSubject } });
  }

  async findByAuthUserId(authUserId: string) {
    return getDatabase().identity.findUnique({ where: { authUserId } });
  }

  async upsertGoogleIdentity(input: {
    googleSubject: string;
    email: string;
    displayName?: string | null;
    avatarUrl?: string | null;
  }) {
    const normalizedEmail = normalizeEmail(input.email);
    return getDatabase().identity.upsert({
      where: { googleSubject: input.googleSubject },
      update: {
        displayEmail: input.email,
        normalizedEmail,
        displayName: input.displayName ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
      create: {
        googleSubject: input.googleSubject,
        normalizedEmail,
        displayEmail: input.email,
        displayName: input.displayName ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
    });
  }

  async upsertBetterAuthIdentity(input: {
    authUserId: string;
    googleSubject: string;
    email: string;
    displayName?: string | null;
    avatarUrl?: string | null;
  }) {
    const database = getDatabase();
    const normalizedEmail = normalizeEmail(input.email);
    const linked = await this.findByAuthUserId(input.authUserId);
    if (linked) {
      return database.identity.update({
        where: { id: linked.id },
        data: {
          googleSubject: input.googleSubject,
          displayEmail: input.email,
          normalizedEmail,
          displayName: input.displayName ?? null,
          avatarUrl: input.avatarUrl ?? null,
        },
      });
    }

    const byGoogle = await this.findByGoogleSubject(input.googleSubject);
    if (byGoogle) {
      return database.identity.update({
        where: { id: byGoogle.id },
        data: {
          authUserId: input.authUserId,
          displayEmail: input.email,
          normalizedEmail,
          displayName: input.displayName ?? null,
          avatarUrl: input.avatarUrl ?? null,
        },
      });
    }

    const byEmail = await database.identity.findUnique({ where: { normalizedEmail } });
    if (byEmail) {
      return database.identity.update({
        where: { id: byEmail.id },
        data: {
          authUserId: input.authUserId,
          googleSubject: input.googleSubject,
          displayEmail: input.email,
          displayName: input.displayName ?? null,
          avatarUrl: input.avatarUrl ?? null,
        },
      });
    }

    return database.identity.create({
      data: {
        authUserId: input.authUserId,
        googleSubject: input.googleSubject,
        normalizedEmail,
        displayEmail: input.email,
        displayName: input.displayName ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
    });
  }

  async setPersona(identityId: string, persona: "candidate" | "recruiter" | "verifier") {
    const database = getDatabase();
    return database.$transaction(async (tx) => {
      const identity = await tx.identity.findUniqueOrThrow({ where: { id: identityId } });
      if (identity.persona && identity.persona !== persona)
        throw new Error("persona_already_selected");
      await tx.identity.update({ where: { id: identityId }, data: { persona } });
      if (persona === "candidate")
        await tx.candidateProfile.upsert({
          where: { identityId },
          update: {},
          create: { identityId },
        });
      if (persona === "recruiter")
        await tx.recruiterProfile.upsert({
          where: { identityId },
          update: {},
          create: { identityId },
        });
      return tx.identity.findUniqueOrThrow({ where: { id: identityId } });
    });
  }

  async setMobile(identityId: string, mobile: string) {
    return getDatabase().identity.update({
      where: { id: identityId },
      data: { normalizedMobile: normalizePhone(mobile) },
    });
  }
}

export class CandidateRepository {
  async getProfile(identityId: string) {
    return getDatabase().candidateProfile.findUnique({
      where: { identityId },
      include: {
        fieldValues: { include: { fieldDefinition: true } },
        employments: true,
        educations: true,
        documents: true,
        preferences: true,
      },
    });
  }

  async listApplicationLedger(candidateId: string, take = 50) {
    return getDatabase().applicationLedger.findMany({
      where: { candidateId },
      include: { jobSnapshot: true },
      orderBy: { createdAt: "desc" },
      take: Math.min(take, 200),
    });
  }

  async updateDynamicField(candidateId: string, fieldDefinitionId: string, valueText: string) {
    const valueHash = createHash("sha256").update(valueText).digest("hex");
    const database = getDatabase();
    return database.$transaction(async (tx) => {
      const existing = await tx.candidateFieldValue.findUnique({
        where: { candidateId_fieldDefinitionId: { candidateId, fieldDefinitionId } },
      });
      const nextVersion = Number(existing?.version ?? 0) + 1;
      const value = await tx.candidateFieldValue.upsert({
        where: { candidateId_fieldDefinitionId: { candidateId, fieldDefinitionId } },
        update: { valueText, valueHash, version: nextVersion },
        create: { candidateId, fieldDefinitionId, valueText, valueHash, version: nextVersion },
      });
      await tx.candidateProfile.update({
        where: { id: candidateId },
        data: { profileVersion: { increment: 1 } },
      });
      await tx.verificationAttestation.updateMany({
        where: {
          candidateId,
          fieldDefinitionId,
          NOT: { verifiedValueHash: valueHash },
          staleAt: null,
        },
        data: { staleAt: new Date() },
      });
      return value;
    });
  }
}

export class SchemaRepository {
  async listEnabled() {
    return getDatabase().profileFieldDefinition.findMany({
      where: { NOT: { state: "disabled" } },
      orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
    });
  }

  async listAll() {
    return getDatabase().profileFieldDefinition.findMany({
      orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
    });
  }
}

export class OutreachRepository {
  async getOwnerLimits() {
    const database = getDatabase();
    const [sessionsRow, sendsRow] = await Promise.all([
      database.appSetting.findUnique({
        where: { key: "outreach.free_tier.daily_research_sessions_limit" },
      }),
      database.appSetting.findUnique({
        where: { key: "outreach.free_tier.daily_sends_limit" },
      }),
    ]);
    const dailyResearchSessions = sessionsRow ? Number.parseInt(sessionsRow.valueText, 10) : 2;
    const dailySends = sendsRow ? Number.parseInt(sendsRow.valueText, 10) : 3;
    if (Number.isNaN(dailyResearchSessions) || dailyResearchSessions <= 0) {
      throw new Error("invalid_daily_research_sessions_limit_setting");
    }
    if (Number.isNaN(dailySends) || dailySends <= 0) {
      throw new Error("invalid_daily_sends_limit_setting");
    }
    return { dailyResearchSessions, dailySends };
  }

  async getPromptContext(identityId: string) {
    const database = getDatabase();
    return database.userPromptContext.findUnique({
      where: { identityId },
    });
  }

  async listVersions(identityId: string) {
    const database = getDatabase();
    return database.userPromptContextVersion.findMany({
      where: { identityId },
      orderBy: { version: "desc" },
      take: 50,
    });
  }

  async createRun(identityId: string, initialStage = "planning") {
    const database = getDatabase();
    const id = crypto.randomUUID();
    return database.outreachRun.create({
      data: {
        id,
        identityId,
        status: "running",
        stage: initialStage,
        startedAt: new Date(),
        errorMessage: null,
      },
    });
  }

  async updateRun(
    runId: string,
    identityId: string,
    data: {
      status?: string;
      stage?: string;
      errorMessage?: string | null;
      completedAt?: Date;
    },
  ) {
    const database = getDatabase();
    return database.outreachRun.update({
      where: { id: runId, identityId },
      data: {
        ...data,
        updatedAt: new Date(),
      },
    });
  }

  async getRun(runId: string, identityId: string) {
    const database = getDatabase();
    const run = await database.outreachRun.findUnique({
      where: { id: runId, identityId },
    });
    if (!run) return null;

    const [contacts, drafts] = await Promise.all([
      database.outreachContact.findMany({
        where: { runId, identityId },
      }),
      database.outreachDraft.findMany({
        where: { runId, identityId },
      }),
    ]);

    return {
      ...run,
      contacts,
      drafts,
    };
  }

  async listRuns(identityId: string, limit = 20) {
    const database = getDatabase();
    return database.outreachRun.findMany({
      where: { identityId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async saveResearchResults(
    identityId: string,
    runId: string,
    validatedDrafts: Array<{
      company: string;
      recipient_name: string;
      recipient_email: string;
      role_or_signal: string;
      fit_reason: string;
      role_source_id: string;
      contact_source_id: string;
      subject: string;
      body_text: string;
      verbatim_evidence_excerpt: string;
      exact_source_url?: string;
      source_type?: string;
    }>,
  ) {
    const database = getDatabase();
    const createdDrafts = [];

    for (const item of validatedDrafts) {
      const contactId = crypto.randomUUID();
      const domain = item.recipient_email.split("@")[1] || "";

      const contact = await database.outreachContact.create({
        data: {
          id: contactId,
          identityId,
          runId,
          email: item.recipient_email,
          name: item.recipient_name,
          domain,
          evidenceExcerpt: item.verbatim_evidence_excerpt,
          evidenceUrl: item.exact_source_url ?? null,
          sourceType: item.source_type ?? "first_party",
          status: "discovered",
        },
      });

      const draftId = crypto.randomUUID();
      const draft = await database.outreachDraft.create({
        data: {
          id: draftId,
          identityId,
          runId,
          contactId: contact.id,
          subject: item.subject,
          bodyText: item.body_text,
          status: "drafted",
        },
      });

      createdDrafts.push({ ...draft, contact });
    }

    return createdDrafts;
  }

  async listDrafts(identityId: string, limit = 50) {
    const database = getDatabase();
    const drafts = await database.outreachDraft.findMany({
      where: { identityId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const contactIds = Array.from(new Set(drafts.map((d: any) => d.contactId).filter(Boolean)));
    const contacts = contactIds.length > 0
      ? await database.outreachContact.findMany({
          where: { identityId },
        })
      : [];
    const contactMap = new Map(contacts.map((c: any) => [c.id, c]));

    return drafts.map((d: any) => ({
      ...d,
      contact: contactMap.get(d.contactId) ?? null,
    }));
  }

  async getExistingContactEmails(identityId: string): Promise<Set<string>> {
    const database = getDatabase();
    const contacts = await database.outreachContact.findMany({
      where: { identityId },
    });
    return new Set(contacts.map((c: any) => c.email.toLowerCase().trim()));
  }

  async listSuppressions(identityId: string) {
    const database = getDatabase();
    return database.suppression.findMany({
      where: { identityId },
      orderBy: { createdAt: "desc" },
    });
  }

  async addSuppression(
    identityId: string,
    data: { email?: string | undefined; domain?: string | undefined; reason?: string | undefined },
  ) {
    const database = getDatabase();
    const id = crypto.randomUUID();
    return database.suppression.create({
      data: {
        id,
        identityId,
        email: data.email?.toLowerCase().trim() ?? null,
        domain: data.domain?.toLowerCase().trim() ?? null,
        reason: data.reason ?? "opt_out",
      },
    });
  }

  async getTodayResearchSessionsCount(identityId: string, timezone: string): Promise<number> {
    const database = getDatabase();
    // Compute start of day in tenant timezone
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = formatter.formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    const dateStr = `${year}-${month}-${day}`;

    // Get runs for this identity and count those matching today's date in that timezone
    const runs = await database.outreachRun.findMany({
      where: { identityId },
    });

    let count = 0;
    for (const r of runs) {
      if (!r.startedAt) continue;
      const runDateStr = formatter.format(new Date(r.startedAt));
      const rParts = formatter.formatToParts(new Date(r.startedAt));
      const rYear = rParts.find((p) => p.type === "year")?.value;
      const rMonth = rParts.find((p) => p.type === "month")?.value;
      const rDay = rParts.find((p) => p.type === "day")?.value;
      if (`${rYear}-${rMonth}-${rDay}` === dateStr) {
        count++;
      }
    }
    return count;
  }

  async getDraft(identityId: string, draftId: string): Promise<any> {
    const database = getDatabase();
    const draft: any = await database.outreachDraft.findFirst({
      where: { id: draftId, identityId },
    });
    if (!draft) return null;
    let contact: any = null;
    if (draft.contactId) {
      contact = await database.outreachContact.findFirst({
        where: { id: draft.contactId, identityId },
      });
    }
    return {
      ...draft,
      contact,
    };
  }

  async getTodaySendsCount(identityId: string, timezone: string): Promise<number> {
    const database = getDatabase();
    const now = new Date();
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = formatter.formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    const dateStr = `${year}-${month}-${day}`;

    const ledgerEntries = await database.sendLedger.findMany({
      where: { identityId },
    });

    const activeStates = new Set(["accepted_by_gmail", "uncertain", "sending"]);
    let count = 0;
    for (const e of ledgerEntries) {
      if (!activeStates.has(e.status)) continue;
      const ts = e.lastAttemptAt || e.createdAt;
      if (!ts) continue;
      const rParts = formatter.formatToParts(new Date(ts));
      const rYear = rParts.find((p) => p.type === "year")?.value;
      const rMonth = rParts.find((p) => p.type === "month")?.value;
      const rDay = rParts.find((p) => p.type === "day")?.value;
      if (`${rYear}-${rMonth}-${rDay}` === dateStr) {
        count++;
      }
    }
    return count;
  }

  async recordSendAttempt(
    identityId: string,
    params: {
      draftId: string;
      recipientEmail: string;
      subject: string;
      contentHash?: string | null;
      idempotencyKey: string;
    },
  ) {
    const database = getDatabase();
    const existing = await database.sendLedger.findFirst({
      where: { idempotencyKey: params.idempotencyKey, identityId },
    });
    if (existing) {
      return database.sendLedger.update({
        where: { id: existing.id },
        data: {
          status: "sending",
          attemptCount: (existing.attemptCount || 0) + 1,
          lastAttemptAt: new Date(),
          updatedAt: new Date(),
        },
      });
    }
    const id = crypto.randomUUID();
    const subjectHash = createHash("sha256")
      .update(params.subject.trim().toLowerCase())
      .digest("hex");
    return database.sendLedger.create({
      data: {
        id,
        identityId,
        draftId: params.draftId,
        recipientEmail: params.recipientEmail.toLowerCase().trim(),
        subjectHash,
        contentHash: params.contentHash ?? null,
        status: "sending",
        idempotencyKey: params.idempotencyKey,
        attemptCount: 1,
        lastAttemptAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
  }

  async updateSendLedgerStatus(
    id: string,
    identityId: string,
    status: string,
    details?: { gmailMessageId?: string | undefined; errorMessage?: string | undefined },
  ) {
    const database = getDatabase();
    const updated = await database.sendLedger.update({
      where: { id },
      data: {
        status,
        ...(details?.gmailMessageId ? { gmailMessageId: details.gmailMessageId } : {}),
        ...(details?.errorMessage !== undefined ? { errorMessage: details.errorMessage } : {}),
        updatedAt: new Date(),
      },
    });

    if (updated?.draftId) {
      if (status === "accepted_by_gmail") {
        await database.outreachDraft.update({
          where: { id: updated.draftId },
          data: { status: "sent", updatedAt: new Date() },
        });
      } else if (status === "rejected") {
        await database.outreachDraft.update({
          where: { id: updated.draftId },
          data: { status: "failed", updatedAt: new Date() },
        });
      }
    }
    return updated;
  }

  async listSendLedger(identityId: string, limit = 50) {
    const database = getDatabase();
    return database.sendLedger.findMany({
      where: { identityId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async getSendLedgerForDraft(identityId: string, draftId: string) {
    const database = getDatabase();
    return database.sendLedger.findMany({
      where: { identityId, draftId },
      orderBy: { createdAt: "desc" },
    });
  }

  async hasPriorSend(identityId: string, recipientEmail: string): Promise<boolean> {
    const database = getDatabase();
    const entries = await database.sendLedger.findMany({
      where: {
        identityId,
        recipientEmail: recipientEmail.toLowerCase().trim(),
      },
    });
    const activeStates = new Set(["accepted_by_gmail", "uncertain", "sending"]);
    return entries.some((e: any) => activeStates.has(e.status));
  }
}

