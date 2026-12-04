import { randomUUID } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";
import { assertApplicationDatabaseRole, verifiedPostgresConnection } from "./runtime-role";

const { Pool } = pg;

type Row = Record<string, any>;
type Where = Record<string, any> | undefined;
type OrderBy = Record<string, any> | Array<Record<string, any>> | undefined;

export interface QueryOptions {
  where?: Where | undefined;
  include?: Record<string, any> | undefined;
  select?: Record<string, any> | undefined;
  orderBy?: OrderBy | undefined;
  take?: number | undefined;
  skip?: number | undefined;
}

const TABLE_MAP: Record<string, any> = {
  identity: schema.identities,
  Identity: schema.identities,
  adminRole: schema.adminRoles,
  AdminRole: schema.adminRoles,
  adminMembership: schema.adminMemberships,
  AdminMembership: schema.adminMemberships,
  auditLog: schema.auditLogs,
  AuditLog: schema.auditLogs,
  profileFieldDefinition: schema.profileFieldDefinitions,
  ProfileFieldDefinition: schema.profileFieldDefinitions,
  candidateProfile: schema.candidateProfiles,
  CandidateProfile: schema.candidateProfiles,
  candidateFieldValue: schema.candidateFieldValues,
  CandidateFieldValue: schema.candidateFieldValues,
  candidateEmployment: schema.candidateEmployments,
  CandidateEmployment: schema.candidateEmployments,
  candidateEducation: schema.candidateEducations,
  CandidateEducation: schema.candidateEducations,
  candidateDocumentLink: schema.candidateDocumentLinks,
  CandidateDocumentLink: schema.candidateDocumentLinks,
  candidatePreference: schema.candidatePreferences,
  CandidatePreference: schema.candidatePreferences,
  recruiterProfile: schema.recruiterProfiles,
  RecruiterProfile: schema.recruiterProfiles,
  recruiterContact: schema.recruiterContacts,
  RecruiterContact: schema.recruiterContacts,
  recruiterCandidateBlacklist: schema.recruiterCandidateBlacklists,
  RecruiterCandidateBlacklist: schema.recruiterCandidateBlacklists,
  verifierProfile: schema.verifierProfiles,
  VerifierProfile: schema.verifierProfiles,
  verifierOffering: schema.verifierOfferings,
  VerifierOffering: schema.verifierOfferings,
  verificationCommissionPolicy: schema.verificationCommissionPolicies,
  VerificationCommissionPolicy: schema.verificationCommissionPolicies,
  verificationTicket: schema.verificationTickets,
  VerificationTicket: schema.verificationTickets,
  verificationTicketCandidate: schema.verificationTicketCandidates,
  VerificationTicketCandidate: schema.verificationTicketCandidates,
  verificationClaim: schema.verificationClaims,
  VerificationClaim: schema.verificationClaims,
  verificationAttestation: schema.verificationAttestations,
  VerificationAttestation: schema.verificationAttestations,
  portal: schema.portals,
  Portal: schema.portals,
  discoveryCycle: schema.discoveryCycles,
  DiscoveryCycle: schema.discoveryCycles,
  jobSnapshot: schema.jobSnapshots,
  JobSnapshot: schema.jobSnapshots,
  jobRequirement: schema.jobRequirements,
  JobRequirement: schema.jobRequirements,
  applicationBlueprint: schema.applicationBlueprints,
  ApplicationBlueprint: schema.applicationBlueprints,
  blueprintField: schema.blueprintFields,
  BlueprintField: schema.blueprintFields,
  blueprintQuestion: schema.blueprintQuestions,
  BlueprintQuestion: schema.blueprintQuestions,
  answerSet: schema.answerSets,
  AnswerSet: schema.answerSets,
  generatedAnswer: schema.generatedAnswers,
  GeneratedAnswer: schema.generatedAnswers,
  applicationLedger: schema.applicationLedger,
  ApplicationLedger: schema.applicationLedger,
  applicationQueueItem: schema.applicationQueueItems,
  ApplicationQueueItem: schema.applicationQueueItems,
  portalCredential: schema.portalCredentials,
  PortalCredential: schema.portalCredentials,
  planDefinition: schema.planDefinitions,
  PlanDefinition: schema.planDefinitions,
  planVersion: schema.planVersions,
  PlanVersion: schema.planVersions,
  entitlementGrant: schema.entitlementGrants,
  EntitlementGrant: schema.entitlementGrants,
  paymentCapabilityApproval: schema.paymentCapabilityApprovals,
  PaymentCapabilityApproval: schema.paymentCapabilityApprovals,
  paymentCustomer: schema.paymentCustomers,
  PaymentCustomer: schema.paymentCustomers,
  paymentRecord: schema.paymentRecords,
  PaymentRecord: schema.paymentRecords,
  refundRecord: schema.refundRecords,
  RefundRecord: schema.refundRecords,
  verificationRefundRequest: schema.verificationRefundRequests,
  VerificationRefundRequest: schema.verificationRefundRequests,
  disputeRecord: schema.disputeRecords,
  DisputeRecord: schema.disputeRecords,
  subscriptionRecord: schema.subscriptionRecords,
  SubscriptionRecord: schema.subscriptionRecords,
  couponDefinition: schema.couponDefinitions,
  CouponDefinition: schema.couponDefinitions,
  couponReservation: schema.couponReservations,
  CouponReservation: schema.couponReservations,
  couponRedemption: schema.couponRedemptions,
  CouponRedemption: schema.couponRedemptions,
  webhookReceipt: schema.webhookReceipts,
  WebhookReceipt: schema.webhookReceipts,
  report: schema.reports,
  Report: schema.reports,
  verifierPayout: schema.verifierPayouts,
  VerifierPayout: schema.verifierPayouts,
  verifierPayoutLine: schema.verifierPayoutLines,
  VerifierPayoutLine: schema.verifierPayoutLines,
  verifierBalanceAdjustment: schema.verifierBalanceAdjustments,
  VerifierBalanceAdjustment: schema.verifierBalanceAdjustments,
  integrationCredential: schema.integrationCredentials,
  IntegrationCredential: schema.integrationCredentials,
  appSetting: schema.appSettings,
  AppSetting: schema.appSettings,

  // Outreach models
  gmailConnection: schema.gmailConnections,
  GmailConnection: schema.gmailConnections,
  userPromptContext: schema.userPromptContexts,
  UserPromptContext: schema.userPromptContexts,
  userPromptContextVersion: schema.userPromptContextVersions,
  UserPromptContextVersion: schema.userPromptContextVersions,
  outreachRun: schema.outreachRuns,
  OutreachRun: schema.outreachRuns,
  outreachContact: schema.outreachContacts,
  OutreachContact: schema.outreachContacts,
  outreachDraft: schema.outreachDrafts,
  OutreachDraft: schema.outreachDrafts,
  sendLedger: schema.sendLedger,
  SendLedger: schema.sendLedger,
  sendQuota: schema.sendQuotas,
  SendQuota: schema.sendQuotas,
  quotaReservation: schema.quotaReservations,
  QuotaReservation: schema.quotaReservations,
  suppression: schema.suppressions,
  Suppression: schema.suppressions,

  // Auth models
  user: schema.user,
  AuthUser: schema.user,
  session: schema.session,
  AuthSession: schema.session,
  account: schema.account,
  AuthAccount: schema.account,
  verification: schema.verification,
  AuthVerification: schema.verification,
};

function buildWhereClause(table: any, where: Where, tableName?: string) {
  if (!where || typeof where !== "object") return undefined;
  const conditions: any[] = [];

  for (const [key, value] of Object.entries(where)) {
    if (key === "NOT") {
      const nested = buildWhereClause(table, value as Where, tableName);
      if (nested) conditions.push(sql`NOT (${nested})`);
      continue;
    }
    if (key === "OR" && Array.isArray(value)) {
      const orConditions = value.map((w) => buildWhereClause(table, w, tableName)).filter(Boolean);
      if (orConditions.length) conditions.push(or(...orConditions));
      continue;
    }
    if (key === "AND" && Array.isArray(value)) {
      const andConditions = value.map((w) => buildWhereClause(table, w, tableName)).filter(Boolean);
      if (andConditions.length) conditions.push(and(...andConditions));
      continue;
    }

    const normTableName = tableName
      ? tableName.charAt(0).toLowerCase() + tableName.slice(1)
      : undefined;
    const tableRelations =
      normTableName && tableName ? RELATIONS[normTableName] || RELATIONS[tableName] : undefined;
    const relation = tableRelations?.[key];
    if (relation && typeof value === "object" && value !== null) {
      const relTable = TABLE_MAP[relation.table];
      if (relTable) {
        const filter = value as Record<string, any>;
        const quantifier = relation.many
          ? filter.some !== undefined
            ? "some"
            : filter.none !== undefined
              ? "none"
              : filter.every !== undefined
                ? "every"
                : "some"
          : "some";
        const nested = relation.many
          ? (filter[quantifier] ?? (quantifier === "some" ? filter : {}))
          : filter;
        const subWhere = buildWhereClause(relTable, nested, relation.table);
        const joinCondition = sql`${relTable[relation.foreignKey]} = ${table[relation.localKey]}`;
        const subQueryWhere = subWhere ? sql`${joinCondition} AND (${subWhere})` : joinCondition;
        const existsQuery = sql`EXISTS (SELECT 1 FROM ${relTable} WHERE ${subQueryWhere})`;
        if (quantifier === "none") {
          conditions.push(sql`NOT (${existsQuery})`);
        } else {
          conditions.push(existsQuery);
        }
        continue;
      }
    }

    // Compound unique keys like identityId_roleId or candidateId_fieldDefinitionId
    if (key.includes("_") && !table[key] && typeof value === "object" && value !== null) {
      for (const [subKey, subVal] of Object.entries(value)) {
        if (table[subKey]) {
          conditions.push(eq(table[subKey], subVal));
        }
      }
      continue;
    }

    const column = table[key];
    if (!column) continue;

    if (value === null) {
      conditions.push(isNull(column));
    } else if (typeof value === "object" && !(value instanceof Date)) {
      if (value.in !== undefined) conditions.push(inArray(column, value.in));
      else if (value.notIn !== undefined) conditions.push(notInArray(column, value.notIn));
      else if (value.gte !== undefined) conditions.push(gte(column, value.gte));
      else if (value.lte !== undefined) conditions.push(lte(column, value.lte));
      else if (value.gt !== undefined) conditions.push(gt(column, value.gt));
      else if (value.lt !== undefined) conditions.push(lt(column, value.lt));
      else if (value.contains !== undefined) conditions.push(like(column, `%${value.contains}%`));
      else if (value.startsWith !== undefined)
        conditions.push(like(column, `${value.startsWith}%`));
      else if (value.endsWith !== undefined) conditions.push(like(column, `%${value.endsWith}`));
      else if (value.not !== undefined) {
        if (value.not === null) conditions.push(isNotNull(column));
        else conditions.push(ne(column, value.not));
      } else {
        conditions.push(eq(column, value));
      }
    } else {
      conditions.push(eq(column, value));
    }
  }

  return conditions.length ? and(...conditions) : undefined;
}

function buildOrderBy(table: any, orderBy: OrderBy) {
  if (!orderBy) return [];
  const entries = Array.isArray(orderBy)
    ? orderBy.flatMap((item) => Object.entries(item))
    : Object.entries(orderBy);

  const clauses: any[] = [];
  for (const [key, direction] of entries) {
    const col = table[key];
    if (!col) continue;
    if (direction === "desc") clauses.push(desc(col));
    else clauses.push(asc(col));
  }
  return clauses;
}

const RELATIONS: Record<
  string,
  Record<string, { table: string; localKey: string; foreignKey: string; many: boolean }>
> = {
  identity: {
    candidate: { table: "candidateProfile", localKey: "id", foreignKey: "identityId", many: false },
    recruiter: { table: "recruiterProfile", localKey: "id", foreignKey: "identityId", many: false },
    verifier: { table: "verifierProfile", localKey: "id", foreignKey: "identityId", many: false },
    adminMemberships: {
      table: "adminMembership",
      localKey: "id",
      foreignKey: "identityId",
      many: true,
    },
    userPromptContext: {
      table: "userPromptContext",
      localKey: "id",
      foreignKey: "identityId",
      many: false,
    },
    gmailConnections: {
      table: "gmailConnection",
      localKey: "id",
      foreignKey: "identityId",
      many: true,
    },
  },
  adminRole: {
    memberships: { table: "adminMembership", localKey: "id", foreignKey: "roleId", many: true },
  },
  adminMembership: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    role: { table: "adminRole", localKey: "roleId", foreignKey: "id", many: false },
  },
  candidateProfile: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    fieldValues: {
      table: "candidateFieldValue",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    employments: {
      table: "candidateEmployment",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    educations: {
      table: "candidateEducation",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    documents: {
      table: "candidateDocumentLink",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    preferences: {
      table: "candidatePreference",
      localKey: "id",
      foreignKey: "candidateId",
      many: false,
    },
    applicationLedger: {
      table: "applicationLedger",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    attestations: {
      table: "verificationAttestation",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    blacklistedBy: {
      table: "recruiterCandidateBlacklist",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    recruiterContacts: {
      table: "recruiterContact",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
  },
  candidateFieldValue: {
    candidate: {
      table: "candidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    fieldDefinition: {
      table: "profileFieldDefinition",
      localKey: "fieldDefinitionId",
      foreignKey: "id",
      many: false,
    },
  },
  recruiterProfile: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    contacts: { table: "recruiterContact", localKey: "id", foreignKey: "recruiterId", many: true },
    blacklists: {
      table: "recruiterCandidateBlacklist",
      localKey: "id",
      foreignKey: "recruiterId",
      many: true,
    },
  },
  verifierProfile: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    offerings: { table: "verifierOffering", localKey: "id", foreignKey: "verifierId", many: true },
    tickets: { table: "verificationTicket", localKey: "id", foreignKey: "verifierId", many: true },
    payouts: { table: "verifierPayout", localKey: "id", foreignKey: "verifierId", many: true },
  },
  verificationTicket: {
    candidate: {
      table: "candidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    verifier: { table: "verifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
    candidates: {
      table: "verificationTicketCandidate",
      localKey: "id",
      foreignKey: "ticketId",
      many: true,
    },
    claims: { table: "verificationClaim", localKey: "id", foreignKey: "ticketId", many: true },
    attestations: {
      table: "verificationAttestation",
      localKey: "id",
      foreignKey: "ticketId",
      many: true,
    },
  },
  verificationTicketCandidate: {
    ticket: { table: "verificationTicket", localKey: "ticketId", foreignKey: "id", many: false },
    candidate: {
      table: "candidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  applicationLedger: {
    candidate: {
      table: "candidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    jobSnapshot: { table: "jobSnapshot", localKey: "jobSnapshotId", foreignKey: "id", many: false },
  },
  planDefinition: {
    versions: { table: "planVersion", localKey: "id", foreignKey: "planId", many: true },
  },
  planVersion: {
    plan: { table: "planDefinition", localKey: "planId", foreignKey: "id", many: false },
  },
  userPromptContext: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    versions: {
      table: "userPromptContextVersion",
      localKey: "id",
      foreignKey: "userPromptContextId",
      many: true,
    },
  },
  outreachRun: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    contacts: { table: "outreachContact", localKey: "id", foreignKey: "runId", many: true },
    drafts: { table: "outreachDraft", localKey: "id", foreignKey: "runId", many: true },
  },
  outreachDraft: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    contact: { table: "outreachContact", localKey: "contactId", foreignKey: "id", many: false },
    run: { table: "outreachRun", localKey: "runId", foreignKey: "id", many: false },
  },
  sendLedger: {
    identity: { table: "identity", localKey: "identityId", foreignKey: "id", many: false },
    draft: { table: "outreachDraft", localKey: "draftId", foreignKey: "id", many: false },
  },
};

export class TableDelegate {
  constructor(
    private tableName: string,
    private table: any,
    private db: NodePgDatabase<typeof schema>,
    private appDb: AppDatabase,
  ) {}

  private async attachIncludes(
    row: Row | null,
    include?: Record<string, any>,
  ): Promise<Row | null> {
    if (!row || !include) return row;
    const result = { ...row };

    const normTableName = this.tableName.charAt(0).toLowerCase() + this.tableName.slice(1);
    const tableRelations = RELATIONS[normTableName] || RELATIONS[this.tableName] || {};

    for (const [relName, relOption] of Object.entries(include)) {
      if (!relOption) continue;
      const relation = tableRelations[relName];
      if (!relation) continue;

      const targetDelegate = this.appDb.getTable(relation.table);
      const foreignVal = row[relation.localKey];
      if (foreignVal === undefined || foreignVal === null) {
        result[relName] = relation.many ? [] : null;
        continue;
      }

      const nestedInclude = typeof relOption === "object" ? relOption.include : undefined;
      const nestedOrderBy = typeof relOption === "object" ? relOption.orderBy : undefined;

      if (relation.many) {
        result[relName] = await targetDelegate.findMany({
          where: { [relation.foreignKey]: foreignVal },
          include: nestedInclude,
          orderBy: nestedOrderBy,
        });
      } else {
        result[relName] = await targetDelegate.findUnique({
          where: { [relation.foreignKey]: foreignVal },
          include: nestedInclude,
        });
      }
    }

    return result;
  }

  async findUnique(options: QueryOptions): Promise<Row | null> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.select().from(this.table);
    if (whereClause) query = query.where(whereClause) as any;
    const rows = await (query.limit(1) as any);
    const row = rows[0] ?? null;
    return this.attachIncludes(row, options.include);
  }

  async findUniqueOrThrow(options: QueryOptions): Promise<Row> {
    const row = await this.findUnique(options);
    if (!row) throw new Error(`${this.tableName}_not_found`);
    return row;
  }

  async findFirst(options: QueryOptions = {}): Promise<Row | null> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.select().from(this.table);
    if (whereClause) query = query.where(whereClause) as any;
    const orderClauses = buildOrderBy(this.table, options.orderBy);
    if (orderClauses.length) query = query.orderBy(...orderClauses) as any;
    const rows = await (query.limit(1) as any);
    const row = rows[0] ?? null;
    return this.attachIncludes(row, options.include);
  }

  async findMany(options: QueryOptions = {}): Promise<Row[]> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.select().from(this.table);
    if (whereClause) query = query.where(whereClause) as any;
    const orderClauses = buildOrderBy(this.table, options.orderBy);
    if (orderClauses.length) query = query.orderBy(...orderClauses) as any;
    if (options.take) query = query.limit(options.take) as any;
    if (options.skip) query = query.offset(options.skip) as any;
    const rows: Row[] = await (query as any);
    if (!options.include) return rows;
    return Promise.all(rows.map((r) => this.attachIncludes(r, options.include) as Promise<Row>));
  }

  async create(options: {
    data: Row;
    select?: Record<string, any> | undefined;
    include?: Record<string, any> | undefined;
  }): Promise<Row> {
    const record: Row = {};
    const nestedWrites: Array<{ relName: string; createData: any }> = [];

    const normTableName = this.tableName.charAt(0).toLowerCase() + this.tableName.slice(1);
    const tableRelations = RELATIONS[normTableName] || RELATIONS[this.tableName] || {};

    for (const [k, v] of Object.entries(options.data)) {
      if (
        v &&
        typeof v === "object" &&
        !Array.isArray(v) &&
        !(v instanceof Date) &&
        "create" in v &&
        tableRelations[k]
      ) {
        nestedWrites.push({ relName: k, createData: v.create });
      } else {
        record[k] = v;
      }
    }

    if (!record.id && this.table.id) record.id = randomUUID();
    const rows = await (this.db.insert(this.table).values(record).returning() as any);
    const parentRow = rows[0];

    for (const { relName, createData } of nestedWrites) {
      const relation = tableRelations[relName];
      if (!relation) continue;
      const targetDelegate = this.appDb.getTable(relation.table);
      const items = Array.isArray(createData) ? createData : [createData];
      for (const item of items) {
        await targetDelegate.create({
          data: {
            ...item,
            [relation.foreignKey]: parentRow[relation.localKey],
          },
        });
      }
    }

    if (!options.include) return parentRow;
    return (await this.attachIncludes(parentRow, options.include))!;
  }

  async update(options: {
    where: Where;
    data: Row;
    select?: Record<string, any> | undefined;
    include?: Record<string, any> | undefined;
  }): Promise<Row> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    if (!whereClause) throw new Error("update_requires_where_clause");
    const dataToSet: Row = { ...options.data };
    if (Object.keys(dataToSet).length === 0) {
      const existing = await this.findUnique({ where: options.where });
      return existing!;
    }
    // Handle increment operations like { profileVersion: { increment: 1 } }
    for (const [k, v] of Object.entries(dataToSet)) {
      if (typeof v === "object" && v !== null && "increment" in v) {
        dataToSet[k] = sql`${this.table[k]} + ${v.increment}`;
      }
    }
    const rows = await (this.db
      .update(this.table)
      .set(dataToSet)
      .where(whereClause)
      .returning() as any);
    if (!options.include) return rows[0];
    return (await this.attachIncludes(rows[0], options.include))!;
  }

  async updateMany(options: { where: Where; data: Row }): Promise<{ count: number }> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.update(this.table).set(options.data);
    if (whereClause) query = query.where(whereClause) as any;
    const rows = await (query.returning() as any);
    return { count: rows.length };
  }

  async upsert(options: {
    where: Where;
    update: Row;
    create: Row;
    select?: Record<string, any> | undefined;
    include?: Record<string, any> | undefined;
  }): Promise<Row> {
    const existing = await this.findUnique({ where: options.where });
    if (existing) {
      if (Object.keys(options.update).length === 0) return existing;
      return this.update({ where: options.where, data: options.update, include: options.include });
    }
    return this.create({ data: options.create, include: options.include });
  }

  async delete(options: { where: Where }): Promise<Row> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    if (!whereClause) throw new Error("delete_requires_where_clause");
    const rows = await (this.db.delete(this.table).where(whereClause).returning() as any);
    return rows[0];
  }

  async deleteMany(options: { where?: Where }): Promise<{ count: number }> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.delete(this.table);
    if (whereClause) query = query.where(whereClause) as any;
    const rows = await (query.returning() as any);
    return { count: rows.length };
  }

  async count(options: { where?: Where } = {}): Promise<number> {
    const whereClause = buildWhereClause(this.table, options.where, this.tableName);
    let query = this.db.select({ count: sql<number>`count(*)` }).from(this.table);
    if (whereClause) query = query.where(whereClause) as any;
    const rows = await (query as any);
    return Number(rows[0]?.count ?? 0);
  }
}

export class AppDatabase {
  public drizzle: NodePgDatabase<typeof schema>;
  public pool: pg.Pool;
  private delegates: Map<string, TableDelegate> = new Map();

  // Typed table delegates
  public identity: TableDelegate;
  public adminRole: TableDelegate;
  public adminMembership: TableDelegate;
  public auditLog: TableDelegate;
  public profileFieldDefinition: TableDelegate;
  public candidateProfile: TableDelegate;
  public candidateFieldValue: TableDelegate;
  public candidateEmployment: TableDelegate;
  public candidateEducation: TableDelegate;
  public candidateDocumentLink: TableDelegate;
  public candidatePreference: TableDelegate;
  public recruiterProfile: TableDelegate;
  public recruiterContact: TableDelegate;
  public recruiterCandidateBlacklist: TableDelegate;
  public verifierProfile: TableDelegate;
  public verifierOffering: TableDelegate;
  public verificationCommissionPolicy: TableDelegate;
  public verificationTicket: TableDelegate;
  public verificationTicketCandidate: TableDelegate;
  public verificationClaim: TableDelegate;
  public verificationAttestation: TableDelegate;
  public portal: TableDelegate;
  public discoveryCycle: TableDelegate;
  public jobSnapshot: TableDelegate;
  public jobRequirement: TableDelegate;
  public applicationBlueprint: TableDelegate;
  public blueprintField: TableDelegate;
  public blueprintQuestion: TableDelegate;
  public answerSet: TableDelegate;
  public generatedAnswer: TableDelegate;
  public applicationLedger: TableDelegate;
  public applicationQueueItem: TableDelegate;
  public portalCredential: TableDelegate;
  public planDefinition: TableDelegate;
  public planVersion: TableDelegate;
  public entitlementGrant: TableDelegate;
  public paymentCapabilityApproval: TableDelegate;
  public paymentCustomer: TableDelegate;
  public paymentRecord: TableDelegate;
  public refundRecord: TableDelegate;
  public verificationRefundRequest: TableDelegate;
  public disputeRecord: TableDelegate;
  public subscriptionRecord: TableDelegate;
  public couponDefinition: TableDelegate;
  public couponReservation: TableDelegate;
  public couponRedemption: TableDelegate;
  public webhookReceipt: TableDelegate;
  public report: TableDelegate;
  public verifierPayout: TableDelegate;
  public verifierPayoutLine: TableDelegate;
  public verifierBalanceAdjustment: TableDelegate;
  public integrationCredential: TableDelegate;
  public appSetting: TableDelegate;

  // Outreach models
  public gmailConnection: TableDelegate;
  public userPromptContext: TableDelegate;
  public userPromptContextVersion: TableDelegate;
  public outreachRun: TableDelegate;
  public outreachContact: TableDelegate;
  public outreachDraft: TableDelegate;
  public sendLedger: TableDelegate;
  public sendQuota: TableDelegate;
  public quotaReservation: TableDelegate;
  public suppression: TableDelegate;

  // Auth models
  public user: TableDelegate;
  public session: TableDelegate;
  public account: TableDelegate;
  public verification: TableDelegate;

  constructor(pool: pg.Pool, dbInstance?: NodePgDatabase<typeof schema>) {
    this.pool = pool;
    this.drizzle = dbInstance ?? drizzle(pool, { schema });

    const createDelegate = (name: string) => {
      const tbl = TABLE_MAP[name];
      if (!tbl) throw new Error(`Unknown table: ${name}`);
      const del = new TableDelegate(name, tbl, this.drizzle, this);
      this.delegates.set(name, del);
      return del;
    };

    this.identity = createDelegate("identity");
    this.adminRole = createDelegate("adminRole");
    this.adminMembership = createDelegate("adminMembership");
    this.auditLog = createDelegate("auditLog");
    this.profileFieldDefinition = createDelegate("profileFieldDefinition");
    this.candidateProfile = createDelegate("candidateProfile");
    this.candidateFieldValue = createDelegate("candidateFieldValue");
    this.candidateEmployment = createDelegate("candidateEmployment");
    this.candidateEducation = createDelegate("candidateEducation");
    this.candidateDocumentLink = createDelegate("candidateDocumentLink");
    this.candidatePreference = createDelegate("candidatePreference");
    this.recruiterProfile = createDelegate("recruiterProfile");
    this.recruiterContact = createDelegate("recruiterContact");
    this.recruiterCandidateBlacklist = createDelegate("recruiterCandidateBlacklist");
    this.verifierProfile = createDelegate("verifierProfile");
    this.verifierOffering = createDelegate("verifierOffering");
    this.verificationCommissionPolicy = createDelegate("verificationCommissionPolicy");
    this.verificationTicket = createDelegate("verificationTicket");
    this.verificationTicketCandidate = createDelegate("verificationTicketCandidate");
    this.verificationClaim = createDelegate("verificationClaim");
    this.verificationAttestation = createDelegate("verificationAttestation");
    this.portal = createDelegate("portal");
    this.discoveryCycle = createDelegate("discoveryCycle");
    this.jobSnapshot = createDelegate("jobSnapshot");
    this.jobRequirement = createDelegate("jobRequirement");
    this.applicationBlueprint = createDelegate("applicationBlueprint");
    this.blueprintField = createDelegate("blueprintField");
    this.blueprintQuestion = createDelegate("blueprintQuestion");
    this.answerSet = createDelegate("answerSet");
    this.generatedAnswer = createDelegate("generatedAnswer");
    this.applicationLedger = createDelegate("applicationLedger");
    this.applicationQueueItem = createDelegate("applicationQueueItem");
    this.portalCredential = createDelegate("portalCredential");
    this.planDefinition = createDelegate("planDefinition");
    this.planVersion = createDelegate("planVersion");
    this.entitlementGrant = createDelegate("entitlementGrant");
    this.paymentCapabilityApproval = createDelegate("paymentCapabilityApproval");
    this.paymentCustomer = createDelegate("paymentCustomer");
    this.paymentRecord = createDelegate("paymentRecord");
    this.refundRecord = createDelegate("refundRecord");
    this.verificationRefundRequest = createDelegate("verificationRefundRequest");
    this.disputeRecord = createDelegate("disputeRecord");
    this.subscriptionRecord = createDelegate("subscriptionRecord");
    this.couponDefinition = createDelegate("couponDefinition");
    this.couponReservation = createDelegate("couponReservation");
    this.couponRedemption = createDelegate("couponRedemption");
    this.webhookReceipt = createDelegate("webhookReceipt");
    this.report = createDelegate("report");
    this.verifierPayout = createDelegate("verifierPayout");
    this.verifierPayoutLine = createDelegate("verifierPayoutLine");
    this.verifierBalanceAdjustment = createDelegate("verifierBalanceAdjustment");
    this.integrationCredential = createDelegate("integrationCredential");
    this.appSetting = createDelegate("appSetting");

    this.gmailConnection = createDelegate("gmailConnection");
    this.userPromptContext = createDelegate("userPromptContext");
    this.userPromptContextVersion = createDelegate("userPromptContextVersion");
    this.outreachRun = createDelegate("outreachRun");
    this.outreachContact = createDelegate("outreachContact");
    this.outreachDraft = createDelegate("outreachDraft");
    this.sendLedger = createDelegate("sendLedger");
    this.sendQuota = createDelegate("sendQuota");
    this.quotaReservation = createDelegate("quotaReservation");
    this.suppression = createDelegate("suppression");

    this.user = createDelegate("user");
    this.session = createDelegate("session");
    this.account = createDelegate("account");
    this.verification = createDelegate("verification");
  }

  getTable(name: string): TableDelegate {
    const existing = this.delegates.get(name);
    if (existing) return existing;
    const tbl = TABLE_MAP[name];
    if (!tbl) throw new Error(`Unknown table: ${name}`);
    const created = new TableDelegate(name, tbl, this.drizzle, this);
    this.delegates.set(name, created);
    return created;
  }

  async $transaction<T>(callback: (tx: AppDatabase) => Promise<T>): Promise<T> {
    return this.drizzle.transaction(async (txDb) => {
      const txDatabase = new AppDatabase(this.pool, txDb as any);
      return callback(txDatabase);
    });
  }

  get raw() {
    return {
      query: (text: string, params?: any[]) => this.pool.query(text, params),
      execute: (query: any) => this.drizzle.execute(query),
    };
  }
}

let activePool: pg.Pool | null = null;
let activeDatabase: AppDatabase | null = null;

export function getDatabase(): AppDatabase {
  if (activeDatabase) return activeDatabase;

  const isTestOrDev =
    process.env.APP_MODE === "test" ||
    process.env.NODE_ENV === "test" ||
    process.env.npm_lifecycle_event?.includes("test") ||
    !process.env.NODE_ENV ||
    process.env.NODE_ENV === "development";

  const connectionString =
    process.env.DATABASE_URL ||
    (isTestOrDev && process.env.APP_MODE !== "production"
      ? `postgresql://postgres:postgres@127.0.0.1:5432/${process.env.POSTGRES_DB || "app"}`
      : undefined);

  if (!connectionString) {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  const production = (process.env.APP_MODE || process.env.NODE_ENV) === "production";
  const poolOptions = {
    ...(production ? verifiedPostgresConnection(connectionString) : { connectionString }),
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ...(production
      ? {
          verify: (client: pg.PoolClient, done: (error?: Error) => void) => {
            void assertApplicationDatabaseRole(client).then(
              () => done(),
              () => {
                done(new Error("application_database_role_verification_failed"));
              },
            );
          },
        }
      : {}),
  };
  activePool = new Pool(poolOptions);

  activeDatabase = new AppDatabase(activePool);
  return activeDatabase;
}

export async function disconnectDatabase(): Promise<void> {
  if (activePool) {
    await activePool.end();
    activePool = null;
    activeDatabase = null;
  }
}
