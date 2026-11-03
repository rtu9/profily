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
}
