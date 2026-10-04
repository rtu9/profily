import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Kysely, MssqlDialect, sql, type Transaction } from "kysely";
import * as Tarn from "tarn";
import * as Tedious from "tedious";

type Row = Record<string, any>;

type Relation = {
  table: string;
  localKey: string;
  foreignKey: string;
  many: boolean;
};

type Include =
  | boolean
  | {
      include?: Record<string, Include> | undefined;
      select?: Record<string, any> | undefined;
      where?: Where;
      orderBy?: OrderBy | undefined;
      take?: number | undefined;
    };
type Where = Record<string, any> | undefined;
type OrderBy = Record<string, any> | Array<Record<string, any>>;

const TABLES = {
  identity: "Identity",
  oAuthCredential: "OAuthCredential",
  session: "Session",
  adminRole: "AdminRole",
  adminMembership: "AdminMembership",
  auditLog: "AuditLog",
  profileFieldDefinition: "ProfileFieldDefinition",
  candidateProfile: "CandidateProfile",
  candidateFieldValue: "CandidateFieldValue",
  candidateEmployment: "CandidateEmployment",
  candidateEducation: "CandidateEducation",
  candidateDocumentLink: "CandidateDocumentLink",
  candidatePreference: "CandidatePreference",
  recruiterProfile: "RecruiterProfile",
  recruiterContact: "RecruiterContact",
  recruiterCandidateBlacklist: "RecruiterCandidateBlacklist",
  verifierProfile: "VerifierProfile",
  verifierOffering: "VerifierOffering",
  verificationCommissionPolicy: "VerificationCommissionPolicy",
  verificationTicket: "VerificationTicket",
  verificationTicketCandidate: "VerificationTicketCandidate",
  verificationClaim: "VerificationClaim",
  verificationAttestation: "VerificationAttestation",
  portal: "Portal",
  discoveryCycle: "DiscoveryCycle",
  jobSnapshot: "JobSnapshot",
  jobRequirement: "JobRequirement",
  applicationBlueprint: "ApplicationBlueprint",
  blueprintField: "BlueprintField",
  blueprintQuestion: "BlueprintQuestion",
  answerSet: "AnswerSet",
  generatedAnswer: "GeneratedAnswer",
  applicationLedger: "ApplicationLedger",
  applicationQueueItem: "ApplicationQueueItem",
  portalCredential: "PortalCredential",
  planDefinition: "PlanDefinition",
  planVersion: "PlanVersion",
  entitlementGrant: "EntitlementGrant",
  paymentCapabilityApproval: "PaymentCapabilityApproval",
  paymentCustomer: "PaymentCustomer",
  paymentRecord: "PaymentRecord",
  refundRecord: "RefundRecord",
  verificationRefundRequest: "VerificationRefundRequest",
  disputeRecord: "DisputeRecord",
  subscriptionRecord: "SubscriptionRecord",
  couponDefinition: "CouponDefinition",
  couponReservation: "CouponReservation",
  couponRedemption: "CouponRedemption",
  webhookReceipt: "WebhookReceipt",
  report: "Report",
  verifierPayout: "VerifierPayout",
  verifierPayoutLine: "VerifierPayoutLine",
  verifierBalanceAdjustment: "VerifierBalanceAdjustment",
  integrationCredential: "IntegrationCredential",
  appSetting: "AppSetting",
} as const;

const RELATIONS: Record<string, Record<string, Relation>> = {
  Identity: {
    oauthCredential: {
      table: "OAuthCredential",
      localKey: "id",
      foreignKey: "identityId",
      many: false,
    },
    sessions: { table: "Session", localKey: "id", foreignKey: "identityId", many: true },
    candidate: { table: "CandidateProfile", localKey: "id", foreignKey: "identityId", many: false },
    recruiter: { table: "RecruiterProfile", localKey: "id", foreignKey: "identityId", many: false },
    verifier: { table: "VerifierProfile", localKey: "id", foreignKey: "identityId", many: false },
    adminMemberships: {
      table: "AdminMembership",
      localKey: "id",
      foreignKey: "identityId",
      many: true,
    },
    reportsFiled: { table: "Report", localKey: "id", foreignKey: "reporterIdentityId", many: true },
    reportsAgainst: {
      table: "Report",
      localKey: "id",
      foreignKey: "subjectIdentityId",
      many: true,
    },
    entitlementGrants: {
      table: "EntitlementGrant",
      localKey: "id",
      foreignKey: "identityId",
      many: true,
    },
  },
  OAuthCredential: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
  },
  Session: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
  },
  AdminRole: {
    memberships: { table: "AdminMembership", localKey: "id", foreignKey: "roleId", many: true },
  },
  AdminMembership: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
    role: { table: "AdminRole", localKey: "roleId", foreignKey: "id", many: false },
  },
  ProfileFieldDefinition: {
    values: {
      table: "CandidateFieldValue",
      localKey: "id",
      foreignKey: "fieldDefinitionId",
      many: true,
    },
    attestations: {
      table: "VerificationAttestation",
      localKey: "id",
      foreignKey: "fieldDefinitionId",
      many: true,
    },
  },
  CandidateProfile: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
    fieldValues: {
      table: "CandidateFieldValue",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    employments: {
      table: "CandidateEmployment",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    educations: {
      table: "CandidateEducation",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    documents: {
      table: "CandidateDocumentLink",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    preferences: {
      table: "CandidatePreference",
      localKey: "id",
      foreignKey: "candidateId",
      many: false,
    },
    applicationLedger: {
      table: "ApplicationLedger",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    queueItems: {
      table: "ApplicationQueueItem",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    portalCredentials: {
      table: "PortalCredential",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    verificationCandidates: {
      table: "VerificationTicketCandidate",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    attestations: {
      table: "VerificationAttestation",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    recruiterContacts: {
      table: "RecruiterContact",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
    blacklistedBy: {
      table: "RecruiterCandidateBlacklist",
      localKey: "id",
      foreignKey: "candidateId",
      many: true,
    },
  },
  CandidateFieldValue: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    fieldDefinition: {
      table: "ProfileFieldDefinition",
      localKey: "fieldDefinitionId",
      foreignKey: "id",
      many: false,
    },
  },
  CandidateEmployment: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  CandidateEducation: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  CandidateDocumentLink: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  CandidatePreference: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  RecruiterProfile: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
    contacts: { table: "RecruiterContact", localKey: "id", foreignKey: "recruiterId", many: true },
    blacklists: {
      table: "RecruiterCandidateBlacklist",
      localKey: "id",
      foreignKey: "recruiterId",
      many: true,
    },
  },
  RecruiterContact: {
    recruiter: {
      table: "RecruiterProfile",
      localKey: "recruiterId",
      foreignKey: "id",
      many: false,
    },
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  RecruiterCandidateBlacklist: {
    recruiter: {
      table: "RecruiterProfile",
      localKey: "recruiterId",
      foreignKey: "id",
      many: false,
    },
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
  },
  VerifierProfile: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
    tickets: { table: "VerificationTicket", localKey: "id", foreignKey: "verifierId", many: true },
    attestations: {
      table: "VerificationAttestation",
      localKey: "id",
      foreignKey: "verifierId",
      many: true,
    },
    offerings: { table: "VerifierOffering", localKey: "id", foreignKey: "verifierId", many: true },
    payouts: { table: "VerifierPayout", localKey: "id", foreignKey: "verifierId", many: true },
    balanceAdjustments: {
      table: "VerifierBalanceAdjustment",
      localKey: "id",
      foreignKey: "verifierId",
      many: true,
    },
  },
  VerifierOffering: {
    verifier: { table: "VerifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
  },
  VerificationTicket: {
    verifier: { table: "VerifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
    candidates: {
      table: "VerificationTicketCandidate",
      localKey: "id",
      foreignKey: "ticketId",
      many: true,
    },
    claims: { table: "VerificationClaim", localKey: "id", foreignKey: "ticketId", many: true },
    attestations: {
      table: "VerificationAttestation",
      localKey: "id",
      foreignKey: "ticketId",
      many: true,
    },
    payoutLines: {
      table: "VerifierPayoutLine",
      localKey: "id",
      foreignKey: "ticketId",
      many: true,
    },
  },
  VerificationTicketCandidate: {
    ticket: { table: "VerificationTicket", localKey: "ticketId", foreignKey: "id", many: false },
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    payoutLine: {
      table: "VerifierPayoutLine",
      localKey: "id",
      foreignKey: "ticketCandidateId",
      many: false,
    },
    refundRequests: {
      table: "VerificationRefundRequest",
      localKey: "id",
      foreignKey: "ticketCandidateId",
      many: true,
    },
  },
  VerificationClaim: {
    ticket: { table: "VerificationTicket", localKey: "ticketId", foreignKey: "id", many: false },
  },
  VerificationAttestation: {
    ticket: { table: "VerificationTicket", localKey: "ticketId", foreignKey: "id", many: false },
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    verifier: { table: "VerifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
    fieldDefinition: {
      table: "ProfileFieldDefinition",
      localKey: "fieldDefinitionId",
      foreignKey: "id",
      many: false,
    },
  },
  Portal: {
    jobs: { table: "JobSnapshot", localKey: "id", foreignKey: "portalId", many: true },
    blueprints: {
      table: "ApplicationBlueprint",
      localKey: "id",
      foreignKey: "portalId",
      many: true,
    },
    credentials: { table: "PortalCredential", localKey: "id", foreignKey: "portalId", many: true },
    queueItems: {
      table: "ApplicationQueueItem",
      localKey: "id",
      foreignKey: "portalId",
      many: true,
    },
  },
  DiscoveryCycle: {
    jobs: { table: "JobSnapshot", localKey: "id", foreignKey: "cycleId", many: true },
  },
  JobSnapshot: {
    cycle: { table: "DiscoveryCycle", localKey: "cycleId", foreignKey: "id", many: false },
    portal: { table: "Portal", localKey: "portalId", foreignKey: "id", many: false },
    requirements: {
      table: "JobRequirement",
      localKey: "id",
      foreignKey: "jobSnapshotId",
      many: true,
    },
    blueprints: {
      table: "ApplicationBlueprint",
      localKey: "id",
      foreignKey: "jobSnapshotId",
      many: true,
    },
    ledger: { table: "ApplicationLedger", localKey: "id", foreignKey: "jobSnapshotId", many: true },
    queueItems: {
      table: "ApplicationQueueItem",
      localKey: "id",
      foreignKey: "jobSnapshotId",
      many: true,
    },
  },
  JobRequirement: {
    jobSnapshot: { table: "JobSnapshot", localKey: "jobSnapshotId", foreignKey: "id", many: false },
  },
  ApplicationBlueprint: {
    portal: { table: "Portal", localKey: "portalId", foreignKey: "id", many: false },
    jobSnapshot: { table: "JobSnapshot", localKey: "jobSnapshotId", foreignKey: "id", many: false },
    fields: { table: "BlueprintField", localKey: "id", foreignKey: "blueprintId", many: true },
    questions: {
      table: "BlueprintQuestion",
      localKey: "id",
      foreignKey: "blueprintId",
      many: true,
    },
    queueItems: {
      table: "ApplicationQueueItem",
      localKey: "id",
      foreignKey: "blueprintId",
      many: true,
    },
  },
  BlueprintField: {
    blueprint: {
      table: "ApplicationBlueprint",
      localKey: "blueprintId",
      foreignKey: "id",
      many: false,
    },
  },
  BlueprintQuestion: {
    blueprint: {
      table: "ApplicationBlueprint",
      localKey: "blueprintId",
      foreignKey: "id",
      many: false,
    },
    answers: { table: "GeneratedAnswer", localKey: "id", foreignKey: "questionId", many: true },
  },
  AnswerSet: {
    answers: { table: "GeneratedAnswer", localKey: "id", foreignKey: "answerSetId", many: true },
    queueItems: {
      table: "ApplicationQueueItem",
      localKey: "id",
      foreignKey: "answerSetId",
      many: true,
    },
  },
  GeneratedAnswer: {
    answerSet: { table: "AnswerSet", localKey: "answerSetId", foreignKey: "id", many: false },
    question: { table: "BlueprintQuestion", localKey: "questionId", foreignKey: "id", many: false },
  },
  ApplicationLedger: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    jobSnapshot: { table: "JobSnapshot", localKey: "jobSnapshotId", foreignKey: "id", many: false },
  },
  ApplicationQueueItem: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    jobSnapshot: { table: "JobSnapshot", localKey: "jobSnapshotId", foreignKey: "id", many: false },
    portal: { table: "Portal", localKey: "portalId", foreignKey: "id", many: false },
    blueprint: {
      table: "ApplicationBlueprint",
      localKey: "blueprintId",
      foreignKey: "id",
      many: false,
    },
    answerSet: { table: "AnswerSet", localKey: "answerSetId", foreignKey: "id", many: false },
  },
  PortalCredential: {
    candidate: {
      table: "CandidateProfile",
      localKey: "candidateId",
      foreignKey: "id",
      many: false,
    },
    portal: { table: "Portal", localKey: "portalId", foreignKey: "id", many: false },
  },
  PlanDefinition: {
    versions: { table: "PlanVersion", localKey: "id", foreignKey: "planId", many: true },
  },
  PlanVersion: {
    plan: { table: "PlanDefinition", localKey: "planId", foreignKey: "id", many: false },
    subscriptions: {
      table: "SubscriptionRecord",
      localKey: "id",
      foreignKey: "planVersionId",
      many: true,
    },
    payments: { table: "PaymentRecord", localKey: "id", foreignKey: "planVersionId", many: true },
    grants: { table: "EntitlementGrant", localKey: "id", foreignKey: "planVersionId", many: true },
  },
  EntitlementGrant: {
    identity: { table: "Identity", localKey: "identityId", foreignKey: "id", many: false },
    planVersion: { table: "PlanVersion", localKey: "planVersionId", foreignKey: "id", many: false },
  },
  PaymentRecord: {
    planVersion: { table: "PlanVersion", localKey: "planVersionId", foreignKey: "id", many: false },
    refunds: { table: "RefundRecord", localKey: "id", foreignKey: "paymentRecordId", many: true },
    disputes: { table: "DisputeRecord", localKey: "id", foreignKey: "paymentRecordId", many: true },
    couponRedemptions: {
      table: "CouponRedemption",
      localKey: "id",
      foreignKey: "paymentRecordId",
      many: true,
    },
  },
  RefundRecord: {
    payment: { table: "PaymentRecord", localKey: "paymentRecordId", foreignKey: "id", many: false },
  },
  VerificationRefundRequest: {
    ticketCandidate: {
      table: "VerificationTicketCandidate",
      localKey: "ticketCandidateId",
      foreignKey: "id",
      many: false,
    },
  },
  DisputeRecord: {
    payment: { table: "PaymentRecord", localKey: "paymentRecordId", foreignKey: "id", many: false },
  },
  SubscriptionRecord: {
    planVersion: { table: "PlanVersion", localKey: "planVersionId", foreignKey: "id", many: false },
  },
  CouponDefinition: {
    redemptions: { table: "CouponRedemption", localKey: "id", foreignKey: "couponId", many: true },
    reservations: {
      table: "CouponReservation",
      localKey: "id",
      foreignKey: "couponId",
      many: true,
    },
  },
  CouponReservation: {
    coupon: { table: "CouponDefinition", localKey: "couponId", foreignKey: "id", many: false },
    redemption: {
      table: "CouponRedemption",
      localKey: "id",
      foreignKey: "reservationId",
      many: false,
    },
  },
  CouponRedemption: {
    coupon: { table: "CouponDefinition", localKey: "couponId", foreignKey: "id", many: false },
    reservation: {
      table: "CouponReservation",
      localKey: "reservationId",
      foreignKey: "id",
      many: false,
    },
    payment: { table: "PaymentRecord", localKey: "paymentRecordId", foreignKey: "id", many: false },
  },
  Report: {
    reporter: { table: "Identity", localKey: "reporterIdentityId", foreignKey: "id", many: false },
    subject: { table: "Identity", localKey: "subjectIdentityId", foreignKey: "id", many: false },
  },
  VerifierPayout: {
    verifier: { table: "VerifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
    lines: { table: "VerifierPayoutLine", localKey: "id", foreignKey: "payoutId", many: true },
    adjustments: {
      table: "VerifierBalanceAdjustment",
      localKey: "id",
      foreignKey: "settledPayoutId",
      many: true,
    },
  },
  VerifierPayoutLine: {
    payout: { table: "VerifierPayout", localKey: "payoutId", foreignKey: "id", many: false },
    ticket: { table: "VerificationTicket", localKey: "ticketId", foreignKey: "id", many: false },
    ticketCandidate: {
      table: "VerificationTicketCandidate",
      localKey: "ticketCandidateId",
      foreignKey: "id",
      many: false,
    },
  },
  VerifierBalanceAdjustment: {
    verifier: { table: "VerifierProfile", localKey: "verifierId", foreignKey: "id", many: false },
    settledPayout: {
      table: "VerifierPayout",
      localKey: "settledPayoutId",
      foreignKey: "id",
      many: false,
    },
  },
};

const CREATED_AT_TABLES = new Set([
  "Identity",
  "OAuthCredential",
  "Session",
  "AdminRole",
  "AdminMembership",
  "AuditLog",
  "ProfileFieldDefinition",
  "CandidateProfile",
  "CandidateDocumentLink",
  "RecruiterProfile",
  "RecruiterContact",
  "RecruiterCandidateBlacklist",
  "VerifierProfile",
  "VerifierOffering",
  "VerificationCommissionPolicy",
  "VerificationTicket",
  "Portal",
  "AnswerSet",
  "GeneratedAnswer",
  "ApplicationLedger",
  "ApplicationQueueItem",
  "PortalCredential",
  "PlanDefinition",
  "PlanVersion",
  "EntitlementGrant",
  "PaymentCustomer",
  "PaymentRecord",
  "RefundRecord",
  "VerificationRefundRequest",
  "DisputeRecord",
  "SubscriptionRecord",
  "CouponDefinition",
  "CouponReservation",
  "WebhookReceipt",
  "Report",
  "VerifierPayout",
  "VerifierPayoutLine",
  "VerifierBalanceAdjustment",
  "IntegrationCredential",
]);

const UPDATED_AT_TABLES = new Set([
  "Identity",
  "OAuthCredential",
  "AdminRole",
  "ProfileFieldDefinition",
  "CandidateProfile",
  "CandidateFieldValue",
  "CandidateDocumentLink",
  "CandidatePreference",
  "RecruiterProfile",
  "VerifierProfile",
  "VerifierOffering",
  "VerificationCommissionPolicy",
  "VerificationTicket",
  "Portal",
  "ApplicationLedger",
  "ApplicationQueueItem",
  "PortalCredential",
  "PlanDefinition",
  "PaymentRecord",
  "RefundRecord",
  "VerificationRefundRequest",
  "DisputeRecord",
  "SubscriptionRecord",
  "CouponDefinition",
  "CouponReservation",
  "VerifierPayout",
  "IntegrationCredential",
  "AppSetting",
]);

const MODEL_DELEGATES = TABLES as Record<string, string>;

function loadEnv(): void {
  if (process.env.DATABASE_URL) return;
  const paths = [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")];
  for (const path of paths) {
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const separator = trimmed.indexOf("=");
      if (separator <= 0) continue;
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      )
        value = value.slice(1, -1);
      if (process.env[key] === undefined) process.env[key] = value;
    }
    if (process.env.DATABASE_URL) return;
  }
}

function booleanSetting(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new Error("DATABASE_URL_boolean_setting_invalid");
}

function positiveIntegerEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`${name}_invalid`);
  return parsed;
}

function parseDatabaseUrl(raw: string): Tedious.ConnectionConfiguration {
  if (!raw.startsWith("sqlserver://")) throw new Error("DATABASE_URL_must_use_sqlserver_scheme");
  const parts = raw.slice("sqlserver://".length).split(";");
  const authority = parts.shift()?.trim();
  if (!authority) throw new Error("DATABASE_URL_server_required");
  const settings = new Map<string, string>();
  for (const part of parts) {
    const separator = part.indexOf("=");
    if (separator > 0)
      settings.set(part.slice(0, separator).trim().toLowerCase(), part.slice(separator + 1).trim());
  }
  const at = authority.lastIndexOf("@");
  const hostPort = at >= 0 ? authority.slice(at + 1) : authority;
  const credentials = at >= 0 ? authority.slice(0, at) : "";
  const [host, portText] = hostPort.split(":");
  const user =
    settings.get("user") ??
    settings.get("username") ??
    (credentials ? decodeURIComponent(credentials.split(":")[0] ?? "") : "");
  const password =
    settings.get("password") ??
    (credentials.includes(":")
      ? decodeURIComponent(credentials.slice(credentials.indexOf(":") + 1))
      : "");
  const database = settings.get("database") ?? settings.get("initial catalog") ?? "";
  const port = Number(settings.get("port") ?? portText ?? "1433");
  if (
    !host ||
    !database ||
    !user ||
    !password ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error("DATABASE_URL_sqlserver_components_invalid");
  return {
    server: host,
    authentication: { type: "default", options: { userName: user, password } },
    options: {
      database,
      port,
      encrypt: booleanSetting(settings.get("encrypt"), true),
      trustServerCertificate: booleanSetting(settings.get("trustservercertificate"), false),
      requestTimeout: positiveIntegerEnv("DATABASE_REQUEST_TIMEOUT_MS", 30_000),
    },
  };
}

function tableRef(table: string, column: string): string {
  return `${table}.${column}`;
}

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function compoundWhere(where: Row): Row {
  const flattened: Row = {};
  for (const [key, value] of Object.entries(where)) {
    if (
      key.includes("_") &&
      isRecord(value) &&
      !Object.keys(value).some((item) => ["in", "not", "gte", "lte", "gt", "lt"].includes(item))
    ) {
      Object.assign(flattened, value);
    } else flattened[key] = value;
  }
  return flattened;
}

class Delegate {
  constructor(
    private readonly database: DatabaseClient,
    private readonly table: string,
  ) {}

  private base() {
    return this.database.raw.selectFrom(this.table as never);
  }

  private expression(eb: any, table: string, input: unknown): any {
    if (!isRecord(input)) return eb.val(true);
    const where = compoundWhere(input);
    const expressions: any[] = [];
    for (const [key, value] of Object.entries(where)) {
      if (key === "AND") {
        const children = Array.isArray(value) ? value : [value];
        expressions.push(eb.and(children.map((child) => this.expression(eb, table, child))));
        continue;
      }
      if (key === "OR") {
        const children = Array.isArray(value) ? value : [value];
        expressions.push(eb.or(children.map((child) => this.expression(eb, table, child))));
        continue;
      }
      if (key === "NOT") {
        expressions.push(eb.not(this.expression(eb, table, value)));
        continue;
      }
      const relation = RELATIONS[table]?.[key];
      if (relation) {
        const filter = isRecord(value) ? value : {};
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
        let query: any = this.database.raw
          .selectFrom(relation.table as never)
          .select("id" as never);
        query = query.whereRef(
          tableRef(relation.table, relation.foreignKey) as never,
          "=",
          tableRef(table, relation.localKey) as never,
        );
        if (nested && isRecord(nested) && Object.keys(nested).length)
          query = query.where((nestedEb: any) => this.expression(nestedEb, relation.table, nested));
        const exists = eb.exists(query);
        expressions.push(quantifier === "none" ? eb.not(exists) : exists);
        continue;
      }
      const column = tableRef(table, key);
      if (isRecord(value)) {
        if (value.in !== undefined) expressions.push(eb(column as never, "in", value.in));
        else if (value.notIn !== undefined)
          expressions.push(eb(column as never, "not in", value.notIn));
        else if (value.gte !== undefined) expressions.push(eb(column as never, ">=", value.gte));
        else if (value.lte !== undefined) expressions.push(eb(column as never, "<=", value.lte));
        else if (value.gt !== undefined) expressions.push(eb(column as never, ">", value.gt));
        else if (value.lt !== undefined) expressions.push(eb(column as never, "<", value.lt));
        else if (value.contains !== undefined)
          expressions.push(eb(column as never, "like", `%${String(value.contains)}%`));
        else if (value.startsWith !== undefined)
          expressions.push(eb(column as never, "like", `${String(value.startsWith)}%`));
        else if (value.endsWith !== undefined)
          expressions.push(eb(column as never, "like", `%${String(value.endsWith)}`));
        else if (value.not !== undefined)
          expressions.push(eb(column as never, value.not === null ? "is not" : "!=", value.not));
        else expressions.push(eb(column as never, "=", value));
      } else if (value === null) expressions.push(eb(column as never, "is", null));
      else expressions.push(eb(column as never, "=", value));
    }
    return expressions.length === 1
      ? expressions[0]
      : expressions.length
        ? eb.and(expressions)
        : eb.val(true);
  }

  private applyWhere(query: any, where: Where): any {
    return where ? query.where((eb: any) => this.expression(eb, this.table, where)) : query;
  }

  private applyOrder(query: any, orderBy: OrderBy | undefined): any {
    if (!orderBy) return query;
    const entries = Array.isArray(orderBy)
      ? orderBy.flatMap((item) => Object.entries(item))
      : Object.entries(orderBy);
    for (const [column, direction] of entries) {
      if (isRecord(direction)) {
        const relation = RELATIONS[this.table]?.[column];
        const nested = Object.entries(direction)[0];
        if (!relation || !nested) continue;
        const [nestedColumn, nestedDirection] = nested;
        const subquery = this.database.raw
          .selectFrom(relation.table as never)
          .select(nestedColumn as never)
          .whereRef(
            tableRef(relation.table, relation.foreignKey) as never,
            "=",
            tableRef(this.table, relation.localKey) as never,
          )
          .top(1);
        query = query.orderBy(sql`(${subquery})` as never, nestedDirection as "asc" | "desc");
      } else
        query = query.orderBy(tableRef(this.table, column) as never, direction as "asc" | "desc");
    }
    return query;
  }

  private projection(row: Row, select: Record<string, any> | undefined): Row {
    if (!select) return row;
    return Object.fromEntries(
      Object.keys(select)
        .filter((key) => select[key])
        .map((key) => [key, row[key]]),
    );
  }

  private async includeRow(
    row: Row,
    include: Record<string, Include> | undefined,
    select?: Record<string, any>,
  ): Promise<Row> {
    const selectedRelations = Object.fromEntries(
      Object.entries(select ?? {}).filter(
        ([name, value]) => RELATIONS[this.table]?.[name] && isRecord(value),
      ),
    );
    if (!include && !Object.keys(selectedRelations).length) return this.projection(row, select);
    const result = { ...this.projection(row, select) };
    for (const [name, options] of Object.entries({ ...(include ?? {}), ...selectedRelations })) {
      const relation = RELATIONS[this.table]?.[name];
      if (!relation) throw new Error(`database_relation_not_defined:${this.table}.${name}`);
      const config = isRecord(options) ? options : {};
      const delegate = new Delegate(this.database, relation.table);
      const childWhere: Row = { [relation.foreignKey]: row[relation.localKey] };
      const mergedWhere = config.where ? { AND: [childWhere, config.where] } : childWhere;
      const children = await delegate.findMany({
        where: mergedWhere,
        include: config.include,
        select: config.select,
        orderBy: config.orderBy,
        take: config.take,
      });
      result[name] = relation.many ? children : (children[0] ?? null);
    }
    return result;
  }

  async findMany(
    args: {
      where?: Where;
      include?: Record<string, Include> | undefined;
      select?: Record<string, any> | undefined;
      orderBy?: OrderBy | undefined;
      take?: number | undefined;
      skip?: number | undefined;
    } = {},
  ): Promise<Row[]> {
    let query: any = this.base().selectAll();
    query = this.applyWhere(query, args.where);
    query = this.applyOrder(query, args.orderBy);
    if (args.skip !== undefined) {
      // SQL Server requires an ORDER BY before OFFSET. An explicit primary-key
      // order keeps compatibility reads deterministic when callers only ask
      // for pagination bounds.
      if (
        !args.orderBy ||
        (Array.isArray(args.orderBy) ? !args.orderBy.length : !Object.keys(args.orderBy).length)
      ) {
        query = query.orderBy(tableRef(this.table, "id") as never, "asc");
      }
      query = query.offset(args.skip);
      if (args.take !== undefined) query = query.fetch(args.take);
    } else if (args.take !== undefined) {
      query = query.top(args.take);
    }
    const rows = (await query.execute()) as Row[];
    return Promise.all(rows.map((row) => this.includeRow(row, args.include, args.select)));
  }

  async findFirst(
    args: {
      where?: Where;
      include?: Record<string, Include> | undefined;
      select?: Record<string, any> | undefined;
      orderBy?: OrderBy | undefined;
    } = {},
  ): Promise<Row | null> {
    const rows = await this.findMany({ ...args, take: 1 });
    return rows[0] ?? null;
  }

  async findUnique(args: {
    where: Where;
    include?: Record<string, Include> | undefined;
    select?: Record<string, any> | undefined;
  }): Promise<Row | null> {
    return this.findFirst(args);
  }

  async findUniqueOrThrow(args: {
    where: Where;
    include?: Record<string, Include> | undefined;
    select?: Record<string, any> | undefined;
  }): Promise<Row> {
    const result = await this.findUnique(args);
    if (!result) throw new Error(`database_record_not_found:${this.table}`);
    return result;
  }

  private async prepareData(
    input: Row,
    parent?: Row,
  ): Promise<{ scalar: Row; nested: Array<[string, Relation, unknown]> }> {
    const scalar: Row = { ...input };
    const nested: Array<[string, Relation, unknown]> = [];
    for (const [key, value] of Object.entries(input)) {
      const relation = RELATIONS[this.table]?.[key];
      if (!relation) continue;
      delete scalar[key];
      nested.push([key, relation, value]);
      if (isRecord(value) && isRecord(value.connect)) scalar[relation.localKey] = value.connect.id;
    }
    if (!scalar.id && this.table !== "AppSetting") scalar.id = randomUUID();
    const now = new Date();
    if (CREATED_AT_TABLES.has(this.table) && "createdAt" in scalar === false)
      scalar.createdAt = now;
    if (UPDATED_AT_TABLES.has(this.table) && !scalar.updatedAt) scalar.updatedAt = now;
    if (parent && !scalar.id && this.table !== "AppSetting") scalar.id = randomUUID();
    return { scalar, nested };
  }

  async create(args: {
    data: Row;
    include?: Record<string, Include> | undefined;
    select?: Record<string, any> | undefined;
  }): Promise<Row> {
    const { scalar, nested } = await this.prepareData(args.data);
    const inserted = await this.database.raw
      .insertInto(this.table as never)
      .values(scalar as never)
      .executeTakeFirst();
    const id = scalar.id ?? (inserted as unknown as Row | undefined)?.id;
    let row = id
      ? await this.findUnique({ where: { id }, include: args.include, select: args.select })
      : await this.findFirst({ where: scalar, include: args.include, select: args.select });
    if (!row) throw new Error(`database_insert_not_returned:${this.table}`);
    for (const [, relation, value] of nested) {
      if (!isRecord(value) || value.create === undefined) continue;
      const records = Array.isArray(value.create) ? value.create : [value.create];
      for (const record of records)
        await new Delegate(this.database, relation.table).create({
          data: { ...record, [relation.foreignKey]: row[relation.localKey] },
        });
    }
    if (nested.length)
      row =
        (await this.findUnique({
          where: { id: row.id },
          include: args.include,
          select: args.select,
        })) ?? row;
    return row;
  }

  async createMany(args: { data: Row[] | Row }): Promise<{ count: number }> {
    const rows = Array.isArray(args.data) ? args.data : [args.data];
    for (const data of rows) await this.create({ data });
    return { count: rows.length };
  }

  private updateValues(data: Row): Row {
    const values: Row = {};
    for (const [key, value] of Object.entries(data)) {
      if (RELATIONS[this.table]?.[key]) continue;
      if (isRecord(value) && value.increment !== undefined)
        values[key] = sql`${sql.ref(tableRef(this.table, key))} + ${value.increment}`;
      else if (isRecord(value) && value.decrement !== undefined)
        values[key] = sql`${sql.ref(tableRef(this.table, key))} - ${value.decrement}`;
      else values[key] = value;
    }
    if (UPDATED_AT_TABLES.has(this.table) && values.updatedAt === undefined)
      values.updatedAt = new Date();
    return values;
  }

  async update(args: {
    where: Where;
    data: Row;
    include?: Record<string, Include> | undefined;
    select?: Record<string, any> | undefined;
  }): Promise<Row> {
    const existing = await this.findUniqueOrThrow({ where: args.where });
    const values = this.updateValues(args.data);
    await this.applyWhere(
      this.database.raw.updateTable(this.table as never).set(values as never),
      args.where,
    ).executeTakeFirst();
    return (
      (await this.findUnique({
        where: { id: existing.id },
        include: args.include,
        select: args.select,
      })) ?? existing
    );
  }

  async updateMany(args: { where?: Where; data: Row }): Promise<{ count: number }> {
    const result = await this.applyWhere(
      this.database.raw.updateTable(this.table as never).set(this.updateValues(args.data) as never),
      args.where,
    ).executeTakeFirst();
    return { count: Number(result.numUpdatedRows ?? 0) };
  }

  async upsert(args: {
    where: Where;
    update: Row;
    create: Row;
    include?: Record<string, Include> | undefined;
    select?: Record<string, any> | undefined;
  }): Promise<Row> {
    const current = await this.findUnique({ where: args.where });
    if (current)
      return this.update({
        where: { id: current.id },
        data: args.update,
        include: args.include,
        select: args.select,
      });
    return this.create({ data: args.create, include: args.include, select: args.select });
  }

  async delete(args: { where: Where }): Promise<Row> {
    const existing = await this.findUniqueOrThrow({ where: args.where });
    await this.applyWhere(
      this.database.raw.deleteFrom(this.table as never),
      args.where,
    ).executeTakeFirst();
    return existing;
  }

  async deleteMany(args: { where?: Where } = {}): Promise<{ count: number }> {
    const result = await this.applyWhere(
      this.database.raw.deleteFrom(this.table as never),
      args.where,
    ).executeTakeFirst();
    return { count: Number(result.numDeletedRows ?? 0) };
  }

  async count(args: { where?: Where } = {}): Promise<number> {
    const result = await this.applyWhere(
      this.base().select(sql<number>`count(*)`.as("count")),
      args.where,
    ).executeTakeFirstOrThrow();
    return Number(result.count);
  }
}

export class DatabaseClient {
  readonly raw: Kysely<unknown>;
  private readonly transaction: boolean;

  constructor(raw: Kysely<unknown>, transaction = false) {
    this.raw = raw;
    this.transaction = transaction;
    for (const [delegate, table] of Object.entries(MODEL_DELEGATES))
      Object.defineProperty(this, delegate, {
        enumerable: true,
        get: () => new Delegate(this, table),
      });
  }

  async $transaction<T>(work: (database: AppDatabase) => Promise<T>): Promise<T> {
    if (this.transaction) return work(this as unknown as AppDatabase);
    return this.raw
      .transaction()
      .execute(async (transaction) => work(new DatabaseClient(transaction, true) as AppDatabase));
  }

  async $disconnect(): Promise<void> {
    await this.raw.destroy();
  }
}

export type AppDatabase = DatabaseClient & Record<keyof typeof TABLES, Delegate>;

let database: AppDatabase | undefined;

export function getDatabase(): AppDatabase {
  if (database) return database;
  loadEnv();
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required for the production database adapter");
  const config = parseDatabaseUrl(rawUrl);
  const max = positiveIntegerEnv("DATABASE_POOL_MAX", 10);
  const dialect = new MssqlDialect({
    tarn: {
      ...Tarn,
      options: {
        min: 0,
        max,
        acquireTimeoutMillis: positiveIntegerEnv("DATABASE_POOL_ACQUIRE_TIMEOUT_MS", 30_000),
        idleTimeoutMillis: positiveIntegerEnv("DATABASE_POOL_IDLE_TIMEOUT_MS", 30_000),
      },
    },
    tedious: { ...Tedious, connectionFactory: () => new Tedious.Connection(config) },
    validateConnections: true,
  });
  database = new DatabaseClient(new Kysely({ dialect })) as AppDatabase;
  return database;
}

export async function disconnectDatabase(): Promise<void> {
  if (!database) return;
  const current = database;
  database = undefined;
  await current.$disconnect();
}

export function tableNames(): readonly string[] {
  return Object.values(TABLES);
}
