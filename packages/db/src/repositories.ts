import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { normalizeEmail, normalizePhone } from "@app/domain";
import { type AppDatabase, getDatabase } from "./connection";

function mapRunRow(row: any): any {
  if (!row) return null;
  return {
    ...row,
    id: row.id,
    identityId: row.identity_id ?? row.identityId,
    status: row.status,
    stage: row.stage,
    attemptCount: row.attempt_count ?? row.attemptCount,
    leaseToken: row.lease_token ?? row.leaseToken,
    leaseExpiresAt: row.lease_expires_at ?? row.leaseExpiresAt,
    checkpointData: row.checkpoint_data ?? row.checkpointData,
    deadLetteredAt: row.dead_lettered_at ?? row.deadLetteredAt,
    errorMessage: row.error_message ?? row.errorMessage,
    startedAt: row.started_at ?? row.startedAt,
    completedAt: row.completed_at ?? row.completedAt,
    createdAt: row.created_at ?? row.createdAt,
    updatedAt: row.updated_at ?? row.updatedAt,
  };
}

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
      if (linked.googleSubject !== input.googleSubject) {
        throw new Error("identity_subject_mismatch");
      }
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
      if (byGoogle.authUserId && byGoogle.authUserId !== input.authUserId) {
        throw new Error("identity_auth_user_mismatch");
      }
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

    // Email is mutable metadata, never proof of account ownership.
    // A conflicting legacy row needs an explicit verified migration/link flow.
    const byEmail = await database.identity.findUnique({ where: { normalizedEmail } });
    if (byEmail) {
      throw new Error("identity_email_conflict");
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
  async withPromptContextLock<T>(
    identityId: string,
    change: (database: AppDatabase) => Promise<T>,
  ): Promise<T> {
    return getDatabase().$transaction(async (database) => {
      await database.raw.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${identityId}, 0))`);
      return change(database);
    });
  }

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
    const dailyResearchSessions =
      sessionsRow && /^\d+$/.test(sessionsRow.valueText) ? Number(sessionsRow.valueText) : NaN;
    const dailySends =
      sendsRow && /^\d+$/.test(sendsRow.valueText) ? Number(sendsRow.valueText) : NaN;
    if (!Number.isSafeInteger(dailyResearchSessions) || dailyResearchSessions <= 0) {
      throw new Error("invalid_daily_research_sessions_limit_setting");
    }
    if (!Number.isSafeInteger(dailySends) || dailySends <= 0) {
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

  /**
   * Atomically reserve one research slot for this tenant's local calendar day.
   * A PostgreSQL transaction-scoped advisory lock serializes both manual and
   * scheduled admissions, including concurrent requests from other processes.
   * Every created run, including a queued or failed one, consumes its slot.
   */
  async tryCreateResearchRun(
    identityId: string,
    timezone: string,
    dailyLimit: number,
    initialStage: "planning" | "queued",
    schedule?: { dueAt: Date; nextRunAt: Date },
  ): Promise<{ id: string } | null> {
    if (!Number.isSafeInteger(dailyLimit) || dailyLimit < 1) {
      throw new Error("invalid_daily_research_sessions_limit_setting");
    }
    // Validate timezone before claiming a connection or mutating any data.
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const database = getDatabase();
    const client = await database.pool.connect();
    try {
      await client.query("BEGIN");
      // Hash collisions only serialize unrelated users; they cannot bypass a
      // quota. The lock is released by COMMIT or ROLLBACK, even on errors.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [identityId]);
      const now = new Date();
      if (schedule) {
        // Recheck the stale dispatcher selection under the same lock used to
        // admit runs. Commit the schedule advance and outbox row together.
        const scheduled = await client.query(
          `UPDATE user_prompt_contexts AS prompt
           SET next_eligible_run_at = $3, last_run_at = $2, updated_at = $2
           WHERE identity_id = $1 AND automation_enabled
             AND (next_eligible_run_at IS NULL OR next_eligible_run_at <= $2)
             AND EXISTS (SELECT 1 FROM gmail_connections
                         WHERE identity_id = $1 AND status = 'connected')
             AND NOT EXISTS (SELECT 1 FROM outreach_runs WHERE identity_id = $1
                             AND status IN ('queued', 'claimed', 'running'))
           RETURNING identity_id`,
          [identityId, schedule.dueAt, schedule.nextRunAt],
        );
        if (scheduled.rowCount !== 1) {
          await client.query("COMMIT");
          return null;
        }
      }
      const today = formatter.format(now);
      const runs = await client.query<{ started_at: Date | null; created_at: Date }>(
        "SELECT started_at, created_at FROM outreach_runs WHERE identity_id = $1",
        [identityId],
      );
      const used = runs.rows.filter(
        (row) => formatter.format(new Date(row.created_at ?? row.started_at)) === today,
      ).length;
      if (used >= dailyLimit) {
        await client.query("COMMIT");
        return null;
      }

      const id = crypto.randomUUID();
      const queued = initialStage === "queued";
      await client.query(
        `INSERT INTO outreach_runs
           (id, identity_id, status, stage, started_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)`,
        [
          id,
          identityId,
          queued ? "queued" : "running",
          queued ? "init" : initialStage,
          queued ? null : now,
          now,
        ],
      );
      await client.query("COMMIT");
      return { id };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async createRun(identityId: string, initialStageOrStatus = "init", explicitStatus?: string) {
    const database = getDatabase();
    const id = crypto.randomUUID();
    const isCompleted = initialStageOrStatus === "completed";
    const isQueued = initialStageOrStatus === "queued";
    const status = explicitStatus ?? (isCompleted ? "completed" : isQueued ? "queued" : "running");
    const stage = isCompleted ? "completed" : isQueued ? "init" : initialStageOrStatus;

    return database.outreachRun.create({
      data: {
        id,
        identityId,
        status,
        stage,
        startedAt: status === "running" ? new Date() : isCompleted ? new Date() : null,
        completedAt: isCompleted ? new Date() : null,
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
      status: run.status as string,
      identityId: run.identityId as string,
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
    leaseToken?: string,
  ) {
    const database = getDatabase();
    // Keep a research batch all-or-nothing. Replay deduplication requires a
    // separate database-backed unique key and is not provided by this transaction.
    return database.$transaction(async (tx) => {
      if (leaseToken !== undefined) {
        // The update locks this run until commit. A failed draft write rolls back
        // completion, and a replay after commit cannot persist another batch.
        const result = await tx.raw.execute(sql`
          UPDATE outreach_runs
          SET status = 'completed', stage = 'completed', lease_token = NULL,
              lease_expires_at = NULL, completed_at = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ${runId} AND identity_id = ${identityId}
            AND status IN ('claimed', 'running') AND lease_token = ${leaseToken}
            AND lease_expires_at > clock_timestamp()
          RETURNING id
        `);
        if (result.rows.length !== 1) throw new Error("outreach_lease_lost");
      } else {
        const run = await tx.outreachRun.findFirst({ where: { id: runId, identityId } });
        if (!run) throw new Error("outreach_run_not_found");
      }

      const createdDrafts = [];
      for (const item of validatedDrafts) {
        const contactId = crypto.randomUUID();
        const domain = item.recipient_email.split("@")[1] || "";
        const contact = await tx.outreachContact.create({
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

        const draft = await tx.outreachDraft.create({
          data: {
            id: crypto.randomUUID(),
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
    });
  }

  async listDrafts(identityId: string, limit = 50) {
    const database = getDatabase();
    const drafts = await database.outreachDraft.findMany({
      where: { identityId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const contactIds = Array.from(new Set(drafts.map((d: any) => d.contactId).filter(Boolean)));
    const contacts =
      contactIds.length > 0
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
      // Queued reservations count before a worker sets startedAt; failed runs
      // also retain their quota usage to prevent repeated free retries.
      // Charge the calendar day on which the run was admitted, not the day
      // on which a delayed worker starts it. Queued runs and failed attempts
      // must never move to a different quota day after later state changes.
      const admittedAt = r.createdAt ?? r.startedAt;
      if (!admittedAt) continue;
      const rParts = formatter.formatToParts(new Date(admittedAt));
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
    // The unique idempotency key is the reservation. Never reopen an existing
    // attempt: concurrent callers must not both reach the provider.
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

  async reserveSendWithinQuota(
    identityId: string,
    params: {
      draftId: string;
      recipientEmail: string;
      subject: string;
      contentHash: string;
      idempotencyKey: string;
      timezone: string;
      dailyLimit: number;
    },
  ): Promise<{ id: string }> {
    if (!Number.isSafeInteger(params.dailyLimit) || params.dailyLimit < 1) {
      throw new Error("invalid_daily_sends_limit_setting");
    }
    const client = await getDatabase().pool.connect();
    try {
      await client.query("BEGIN");
      // Shared admission lock is fenced by the owner's exclusive global stop
      // change. Already committed reservations remain in-flight.
      await client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended($1,0))",["outreach-global-stop"]);
      const stop = await client.query<{value_text:string}>(
        "SELECT value_text FROM app_settings WHERE key='outreach.emergency_stop'",
      );
      if (process.env.OUTREACH_EMERGENCY_STOP === "true" || stop.rows[0]?.value_text === "true")
        throw new Error("emergency_stop_active");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `outreach-send:${identityId}`,
      ]);
      const count = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM send_ledger
         WHERE identity_id = $1 AND status IN ('accepted_by_gmail', 'uncertain', 'sending')
         AND ((COALESCE(last_attempt_at, created_at) AT TIME ZONE 'UTC') AT TIME ZONE $2)::date
           = (CURRENT_TIMESTAMP AT TIME ZONE $2)::date`,
        [identityId, params.timezone],
      );
      if (Number(count.rows[0]?.count) >= params.dailyLimit) {
        throw new Error("daily_send_quota_exceeded");
      }
      // A second draft to the same recipient must not bypass deduplication.
      // This check shares the tenant advisory lock with the quota reservation,
      // closing the race between concurrent requests for different drafts.
      const priorRecipient = await client.query(
        `SELECT 1 FROM send_ledger
         WHERE identity_id = $1
           AND lower(recipient_email) = $2
           AND status IN ('sending', 'uncertain', 'accepted_by_gmail')
         LIMIT 1`,
        [identityId, params.recipientEmail.toLowerCase().trim()],
      );
      if (priorRecipient.rowCount) {
        throw new Error("recipient_already_contacted_or_uncertain");
      }
      const id = crypto.randomUUID();
      const subjectHash = createHash("sha256")
        .update(params.subject.trim().toLowerCase())
        .digest("hex");
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO send_ledger
          (id, identity_id, draft_id, recipient_email, subject_hash, content_hash, status,
           idempotency_key, attempt_count, last_attempt_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'sending', $7, 1,
                 CURRENT_TIMESTAMP AT TIME ZONE 'UTC', CURRENT_TIMESTAMP AT TIME ZONE 'UTC', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
         ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
        [
          id,
          identityId,
          params.draftId,
          params.recipientEmail.toLowerCase().trim(),
          subjectHash,
          params.contentHash,
          params.idempotencyKey,
        ],
      );
      if (!inserted.rows[0]) throw new Error("send_already_reserved");
      await client.query("COMMIT");
      return inserted.rows[0];
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async recoverInterruptedGmailSends(ageSeconds: number, batchSize: number): Promise<number> {
    if (!Number.isInteger(ageSeconds) || ageSeconds < 120 || ageSeconds > 86400 ||
        !Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100)
      throw new Error("invalid_send_recovery_settings");
    const updated = await getDatabase().pool.query(
      `WITH stale AS (
         SELECT id FROM send_ledger
         WHERE status='sending'
           AND COALESCE(last_attempt_at,created_at) <=
               (now() AT TIME ZONE 'UTC') - ($1::int * interval '1 second')
         ORDER BY COALESCE(last_attempt_at,created_at),id
         FOR UPDATE SKIP LOCKED LIMIT $2
       )
       UPDATE send_ledger AS s
       SET status='uncertain', error_message='Gmail dispatch was interrupted. Review Gmail Sent.',
           updated_at=now() AT TIME ZONE 'UTC'
       FROM stale WHERE s.id=stale.id AND s.status='sending'`,
      [ageSeconds, batchSize],
    );
    return updated.rowCount ?? 0;
  }

  async updateSendLedgerStatus(
    id: string,
    identityId: string,
    status: string,
    details?: { gmailMessageId?: string | undefined; errorMessage?: string | undefined },
  ) {
    // This is a monotonic terminal transition. A Gmail response can arrive
    // before a database ACK fails; do not downgrade an already accepted send
    // to uncertain or mutate another tenant's entry.
    if (!["accepted_by_gmail", "uncertain", "rejected"].includes(status))
      throw new Error("invalid_send_ledger_transition");
    if (details?.gmailMessageId &&
        !/^[A-Za-z0-9_-]{6,128}$/.test(details.gmailMessageId))
      throw new Error("invalid_gmail_message_id");
    const client = await getDatabase().pool.connect();
    let active = false;
    try {
      await client.query("BEGIN");
      active = true;
      const changed = await client.query<{
        id: string; draft_id: string | null; status: string;
      }>(
        `UPDATE send_ledger
         SET status = $3,
             gmail_message_id = COALESCE($4::text, gmail_message_id),
             error_message = CASE WHEN $5::boolean THEN $6::text
                                  ELSE error_message END,
             updated_at = now()
         WHERE id = $1 AND identity_id = $2
           AND (status='sending' OR (
             status='uncertain' AND $3='accepted_by_gmail' AND $4::text IS NOT NULL
             AND error_message='Gmail dispatch was interrupted. Review Gmail Sent.'
           ))
         RETURNING id,draft_id,status`,
        [
          id, identityId, status, details?.gmailMessageId ?? null,
          details?.errorMessage !== undefined,
          details?.errorMessage ?? null,
        ],
      );
      const updated = changed.rows[0];
      if (!updated) throw new Error("send_ledger_transition_conflict");
      if (updated.draft_id && (status === "accepted_by_gmail" || status === "rejected")) {
        await client.query(
          `UPDATE outreach_drafts SET status = $3, updated_at = now()
           WHERE identity_id = $1 AND id = $2`,
          [identityId, updated.draft_id,
           status === "accepted_by_gmail" ? "sent" : "failed"],
        );
      }
      await client.query("COMMIT");
      active = false;
      return {
        id: updated.id, draftId: updated.draft_id, status: updated.status,
      };
    } catch (error) {
      if (active) {
        try { await client.query("ROLLBACK"); }
        catch { /* preserve original error */ }
      }
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Only a tenant's authenticated operator may attest an uncertain Gmail
   * outcome. This updates a locked ledger row and writes an audit event in
   * the same transaction. It does NOT send, retry, or release daily quota.
   */
  async confirmUncertainGmailSend(
    identityId: string, ledgerId: string, gmailMessageId: string,
  ): Promise<{ id: string; status: "accepted_by_gmail" }> {
    if (!/^[A-Za-z0-9_-]{6,128}$/.test(gmailMessageId))
      throw new Error("invalid_gmail_message_id");
    const client = await getDatabase().pool.connect();
    try {
      await client.query("BEGIN");
      // Serialize attestations for a tenant before checking reused Gmail
      // message IDs. Concurrent confirmations of different entries must
      // not independently accept the same remote message.
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        ["gmail-reconciliation:" + identityId],
      );
      const target = await client.query<{ id: string; draft_id: string | null }>(
        `SELECT id, draft_id FROM send_ledger
         WHERE identity_id = $1 AND id = $2 AND status = 'uncertain'
         FOR UPDATE`,
        [identityId, ledgerId],
      );
      if (!target.rows[0]) throw new Error("send_reconciliation_unavailable");
      const reuse = await client.query(
        `SELECT 1 FROM send_ledger WHERE identity_id = $1
           AND gmail_message_id = $2 AND id <> $3 LIMIT 1`,
        [identityId, gmailMessageId, ledgerId],
      );
      if (reuse.rowCount) throw new Error("gmail_message_id_already_attested");
      const updated = await client.query<{ id: string }>(
        `UPDATE send_ledger
         SET status = 'accepted_by_gmail', gmail_message_id = $3,
             error_message = 'Manually confirmed from Gmail Sent (not API-verified)',
             updated_at = now()
         WHERE identity_id = $1 AND id = $2 AND status = 'uncertain'
         RETURNING id`,
        [identityId, ledgerId, gmailMessageId],
      );
      if (!updated.rows[0]) throw new Error("send_reconciliation_unavailable");
      if (target.rows[0].draft_id) {
        await client.query(
          `UPDATE outreach_drafts SET status = 'sent', updated_at = now()
           WHERE identity_id = $1 AND id = $2`,
          [identityId, target.rows[0].draft_id],
        );
      }
      await client.query(
        `INSERT INTO audit_logs
          (id, action, actor_identity_id, target_type, target_id, metadata)
         VALUES ($1, 'outreach.manual_gmail_confirmation', $2, 'send_ledger',
                 $3, $4)`,
        [crypto.randomUUID(), identityId, ledgerId,
          JSON.stringify({ method: "explicit_user_attestation" })],
      );
      await client.query("COMMIT");
      return { id: ledgerId, status: "accepted_by_gmail" };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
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

  async getEmergencyStop(): Promise<boolean> {
    const database = getDatabase();
    const row = await database.appSetting.findUnique({
      where: { key: "outreach.emergency_stop" },
    });
    return row?.valueText === "true" || process.env.OUTREACH_EMERGENCY_STOP === "true";
  }

  async setEmergencyStop(enabled: boolean, actorIdentityId?: string): Promise<void> {
    // The public administration API always supplies the verified system
    // owner's identity. Legacy test/seed calls with no actor retain their
    // existing behavior; they are not exposed as HTTP operations.
    if (actorIdentityId) {
      const client = await getDatabase().pool.connect();
      let active = false;
      try {
        await client.query("BEGIN");
        active = true;
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["outreach-global-stop"]);
        await client.query(
          `INSERT INTO app_settings
             (id,key,value_text,value_type,is_secret,created_at,updated_at)
           VALUES($1,'outreach.emergency_stop',$2,'boolean',false,now(),now())
           ON CONFLICT(key) DO UPDATE
             SET value_text=EXCLUDED.value_text,updated_at=now()`,
          [crypto.randomUUID(), enabled ? "true" : "false"],
        );
        await client.query(
          `INSERT INTO audit_logs
             (id,action,actor_identity_id,target_type,target_id,metadata)
           VALUES($1,'outreach.emergency_stop_changed',$2,
                  'app_settings',NULL,$3)`,
          [crypto.randomUUID(),actorIdentityId,JSON.stringify({ enabled })],
        );
        await client.query("COMMIT");
        active = false;
      } catch (error) {
        if (active) {
          try { await client.query("ROLLBACK"); }
          catch { /* preserve original failure */ }
        }
        throw error;
      } finally {
        client.release();
      }
      return;
    }
    const database = getDatabase();
    const existing = await database.appSetting.findUnique({
      where: { key: "outreach.emergency_stop" },
    });
    if (existing) {
      await database.appSetting.update({
        where: { id: existing.id },
        data: { valueText: enabled ? "true" : "false", updatedAt: new Date() },
      });
    } else {
      await database.appSetting.create({
        data: {
          id: crypto.randomUUID(),
          key: "outreach.emergency_stop",
          valueText: enabled ? "true" : "false",
          valueType: "boolean",
          isSecret: false,
        },
      });
    }
  }

  async getDispatcherSettings() {
    const database = getDatabase();
    const [stopRow, batchRow, intervalRow, cadenceRow, leaseRow, attemptsRow] = await Promise.all([
      database.appSetting.findUnique({ where: { key: "outreach.emergency_stop" } }),
      database.appSetting.findUnique({ where: { key: "outreach.dispatcher.batch_size" } }),
      database.appSetting.findUnique({ where: { key: "outreach.dispatcher.interval_seconds" } }),
      database.appSetting.findUnique({ where: { key: "outreach.dispatcher.run_interval_hours" } }),
      database.appSetting.findUnique({ where: { key: "outreach.worker.lease_seconds" } }),
      database.appSetting.findUnique({ where: { key: "outreach.worker.max_attempts" } }),
    ]);

    const emergencyStop =
      stopRow?.valueText === "true" || process.env.OUTREACH_EMERGENCY_STOP === "true";
    const strictCount = (value: unknown) => {
      if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value))
        throw new Error("outreach_owner_settings_not_configured");
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed))
        throw new Error("outreach_owner_settings_not_configured");
      return parsed;
    };
    const batchSize = strictCount(batchRow?.valueText);
    const intervalSeconds = strictCount(intervalRow?.valueText);
    const runIntervalHours = strictCount(cadenceRow?.valueText);
    if (runIntervalHours > 8760) throw new Error("invalid_outreach_run_interval_hours");
    const leaseSeconds = strictCount(leaseRow?.valueText);
    const maxAttempts = strictCount(attemptsRow?.valueText);

    return {
      emergencyStop, batchSize, intervalSeconds, runIntervalHours, leaseSeconds, maxAttempts,
    };
  }

  async findDueTenants(limit = 10, now = new Date()) {
    const database = getDatabase();
    const query = `
      SELECT 
        upc.identity_id AS "identityId",
        upc.timezone,
        upc.next_eligible_run_at AS "nextEligibleRunAt",
        upc.last_run_at AS "lastRunAt",
        gc.status AS "gmailStatus"
      FROM user_prompt_contexts upc
      INNER JOIN gmail_connections gc ON gc.identity_id = upc.identity_id AND gc.status = 'connected'
      WHERE upc.automation_enabled = true
        AND (upc.next_eligible_run_at IS NULL OR upc.next_eligible_run_at <= $1)
        AND NOT EXISTS (
          SELECT 1 FROM outreach_runs r
          WHERE r.identity_id = upc.identity_id
            AND r.status IN ('queued', 'claimed', 'running')
        )
      ORDER BY COALESCE(upc.next_eligible_run_at, upc.created_at) ASC
      LIMIT $2;
    `;
    const res = await database.raw.query(query, [now, limit]);
    return res.rows as Array<{
      identityId: string;
      timezone: string;
      nextEligibleRunAt: Date | null;
      lastRunAt: Date | null;
      gmailStatus: string;
    }>;
  }

  /**
   * Durable queue recovery: a dispatcher atomically marks stale unfinished
   * outbox rows for re-enqueue. At-least-once transport is intentional;
   * workers use fenced SQL leases and must tolerate duplicate queue copies.
   */
  async claimStaleOutreachRuns(limit: number, minAgeSeconds: number) {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger(minAgeSeconds) ||
      minAgeSeconds < 1
    ) {
      throw new Error("invalid_outreach_recovery_settings");
    }
    const result = await getDatabase().raw.query(
      `WITH stale AS (
         SELECT id FROM outreach_runs
         WHERE status IN ('queued', 'claimed', 'running')
           AND (lease_expires_at IS NULL OR lease_expires_at < CURRENT_TIMESTAMP)
           AND updated_at < CURRENT_TIMESTAMP - ($2 || ' seconds')::interval
         ORDER BY updated_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       UPDATE outreach_runs AS r SET updated_at = CURRENT_TIMESTAMP
       FROM stale WHERE r.id = stale.id
       RETURNING r.id AS "jobId", r.identity_id AS "identityId"`,
      [limit, minAgeSeconds],
    );
    return result.rows as Array<{ jobId: string; identityId: string }>;
  }

  async claimRunLease(
    runId: string,
    leaseToken: string,
    leaseSecondsOrDate: number | Date,
    _now?: Date,
    expectedIdentityId?: string,
  ) {
    const database = getDatabase();
    const seconds =
      typeof leaseSecondsOrDate === "number"
        ? leaseSecondsOrDate
        : Math.max(1, Math.round((leaseSecondsOrDate.getTime() - Date.now()) / 1000));

    const query = `
      UPDATE outreach_runs
      SET status = 'claimed',
          lease_token = $1,
          lease_expires_at = CURRENT_TIMESTAMP + ($2 || ' seconds')::interval,
          attempt_count = attempt_count + 1,
          started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = $3
        AND (lease_expires_at IS NULL OR lease_expires_at < CURRENT_TIMESTAMP)
        AND status NOT IN ('completed', 'failed', 'dead_letter')
        AND ($4::text IS NULL OR identity_id = $4)
      RETURNING *;
    `;
    const res = await database.raw.query(query, [
      leaseToken,
      seconds,
      runId,
      expectedIdentityId ?? null,
    ]);
    return mapRunRow(res.rows[0]);
  }

  async checkpointRun(
    runId: string,
    leaseToken: string,
    stage: string,
    checkpointData?: Record<string, unknown>,
    now = new Date(),
  ) {
    const database = getDatabase();
    const serialized = checkpointData ? JSON.stringify(checkpointData) : null;
    const query = `
      UPDATE outreach_runs
      SET stage = $1,
          checkpoint_data = $2,
          updated_at = $3
      WHERE id = $4 AND lease_token = $5
        AND lease_expires_at > CURRENT_TIMESTAMP
      RETURNING *;
    `;
    const res = await database.raw.query(query, [stage, serialized, now, runId, leaseToken]);
    return mapRunRow(res.rows[0]);
  }

  async extendRunLease(
    runId: string,
    leaseToken: string,
    newLeaseExpiresAt: Date,
    now = new Date(),
  ) {
    const database = getDatabase();
    const query = `
      UPDATE outreach_runs
      SET lease_expires_at = $1,
          updated_at = $2
      WHERE id = $3 AND lease_token = $4
        AND status IN ('claimed', 'running')
        AND lease_expires_at > CURRENT_TIMESTAMP
        AND $1 > CURRENT_TIMESTAMP
      RETURNING *;
    `;
    const res = await database.raw.query(query, [newLeaseExpiresAt, now, runId, leaseToken]);
    return mapRunRow(res.rows[0]);
  }

  async completeRun(runId: string, leaseToken: string, now = new Date()) {
    const database = getDatabase();
    const query = `
      UPDATE outreach_runs
      SET status = 'completed',
          stage = 'completed',
          completed_at = $1,
          lease_token = NULL,
          lease_expires_at = NULL,
          updated_at = $1
      WHERE id = $2 AND lease_token = $3
        AND lease_expires_at > CURRENT_TIMESTAMP
      RETURNING *;
    `;
    const res = await database.raw.query(query, [now, runId, leaseToken]);
    return mapRunRow(res.rows[0]);
  }

  async failRun(
    runId: string,
    leaseToken: string,
    errorMessage: string,
    maxAttempts = 3,
    now = new Date(),
  ) {
    const database = getDatabase();
    const existing = await database.outreachRun.findUnique({ where: { id: runId } });
    const attemptCount = existing?.attemptCount ?? 1;
    const isTerminal = attemptCount >= maxAttempts;

    const query = isTerminal
      ? `
        UPDATE outreach_runs
        SET status = 'dead_letter',
            stage = 'dead_letter',
            dead_lettered_at = $1,
            error_message = $2,
            lease_token = NULL,
            lease_expires_at = NULL,
            updated_at = $1
        WHERE id = $3 AND lease_token = $4
        RETURNING *;
      `
      : `
        UPDATE outreach_runs
        SET status = 'queued',
            error_message = $2,
            lease_token = NULL,
            lease_expires_at = NULL,
            updated_at = $1
        WHERE id = $3 AND lease_token = $4
        RETURNING *;
      `;
    const res = await database.raw.query(query, [now, errorMessage, runId, leaseToken]);
    return mapRunRow(res.rows[0]);
  }

  async updateTenantSchedule(identityId: string, nextEligibleRunAt: Date, lastRunAt = new Date()) {
    const database = getDatabase();
    return database.userPromptContext.update({
      where: { identityId },
      data: {
        nextEligibleRunAt,
        lastRunAt,
        updatedAt: new Date(),
      },
    });
  }

  async toggleTenantAutomation(identityId: string, enabled: boolean) {
    const database = getDatabase();
    return database.userPromptContext.update({
      where: { identityId },
      data: {
        automationEnabled: enabled,
        updatedAt: new Date(),
      },
    });
  }

  async listOperationsTenants() {
    const database = getDatabase();
    const query = `
      SELECT 
        i.id AS "identityId",
        i.display_email AS "email",
        i.display_name AS "displayName",
        COALESCE(upc.automation_enabled, false) AS "automationEnabled",
        upc.timezone,
        upc.next_eligible_run_at AS "nextEligibleRunAt",
        upc.last_run_at AS "lastRunAt",
        COALESCE(upc.consecutive_failures, 0) AS "consecutiveFailures",
        gc.status AS "gmailStatus",
        gc.last_connected_at AS "gmailConnectedAt"
      FROM identities i
      LEFT JOIN user_prompt_contexts upc ON upc.identity_id = i.id
      LEFT JOIN gmail_connections gc ON gc.identity_id = i.id
      WHERE upc.id IS NOT NULL OR gc.id IS NOT NULL
      ORDER BY i.created_at DESC;
    `;
    const res = await database.raw.query(query, []);
    return res.rows as Array<{
      identityId: string;
      email: string;
      displayName: string | null;
      automationEnabled: boolean;
      timezone: string | null;
      nextEligibleRunAt: Date | null;
      lastRunAt: Date | null;
      consecutiveFailures: number;
      gmailStatus: string | null;
      gmailConnectedAt: Date | null;
    }>;
  }

  async listRecentRuns(limit = 50) {
    const database = getDatabase();
    const query = `
      SELECT 
        r.id,
        r.identity_id AS "identityId",
        i.display_email AS "tenantEmail",
        r.status,
        r.stage,
        r.attempt_count AS "attemptCount",
        r.lease_expires_at AS "leaseExpiresAt",
        r.error_message AS "errorMessage",
        r.checkpoint_data AS "checkpointData",
        r.dead_lettered_at AS "deadLetteredAt",
        r.started_at AS "startedAt",
        r.completed_at AS "completedAt",
        r.created_at AS "createdAt"
      FROM outreach_runs r
      LEFT JOIN identities i ON i.id = r.identity_id
      ORDER BY r.created_at DESC
      LIMIT $1;
    `;
    const res = await database.raw.query(query, [limit]);
    return res.rows as Array<{
      id: string;
      identityId: string;
      tenantEmail: string | null;
      status: string;
      stage: string;
      attemptCount: number;
      leaseExpiresAt: Date | null;
      errorMessage: string | null;
      checkpointData: string | null;
      deadLetteredAt: Date | null;
      startedAt: Date | null;
      completedAt: Date | null;
      createdAt: Date;
    }>;
  }
}
