import { z } from "zod";

export const PersonaSchema = z.enum(["candidate", "recruiter", "verifier"]);
export type Persona = z.infer<typeof PersonaSchema>;

export const AdminPermissionSchema = z.enum([
  "users.moderate",
  "schema.manage",
  "recruiters.manage",
  "verifiers.manage",
  "verification.policy",
  "verification.payout.manage",
  "commercial.manage",
  "integrations.manage",
  "billing.manage",
  "coupons.manage",
  "job_feed.manage",
  "queues.manage",
  "ai.manage",
  "features.manage",
  "analytics.view",
  "admins.manage",
]);
export type AdminPermission = z.infer<typeof AdminPermissionSchema>;

export const PlanStateSchema = z.enum(["enabled", "disabled", "coming_soon"]);
export type PlanState = z.infer<typeof PlanStateSchema>;

export const RecruiterApprovalSchema = z.enum(["pending", "approved", "suspended", "rejected"]);
export type RecruiterApproval = z.infer<typeof RecruiterApprovalSchema>;

export const PortalHealthSchema = z.enum(["healthy", "degraded", "circuit_open", "unknown"]);
export type PortalHealth = z.infer<typeof PortalHealthSchema>;

export const ProfileFieldStateSchema = z.enum(["enabled", "disabled", "mandatory"]);
export const ProfileFieldTypeSchema = z.enum([
  "text",
  "textarea",
  "number",
  "date",
  "email",
  "phone",
  "url",
  "pdf_url",
  "boolean",
  "select",
  "multi_select",
]);
export type ProfileFieldState = z.infer<typeof ProfileFieldStateSchema>;
export type ProfileFieldType = z.infer<typeof ProfileFieldTypeSchema>;

export const FieldVisibilitySchema = z.enum([
  "recruiter_searchable",
  "recruiter_visible",
  "application_only",
  "verification_only",
  "private",
  "protected",
]);
export type FieldVisibility = z.infer<typeof FieldVisibilitySchema>;

export const ProfileFieldDefinitionSchema = z.object({
  id: z.string().min(1),
  key: z.string().regex(/^[a-z][a-z0-9_.-]*$/),
  label: z.string().min(1).max(120),
  description: z.string().max(600).optional(),
  state: ProfileFieldStateSchema,
  type: ProfileFieldTypeSchema,
  visibility: FieldVisibilitySchema,
  maxLength: z.number().int().positive().max(10_000).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  pattern: z.string().max(300).optional(),
  options: z.array(z.string().min(1).max(160)).max(500).optional(),
  verificationCategory: z.string().max(80).optional(),
  allowRecruiterFilter: z.boolean().default(false),
  allowJobMatching: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
});
export type ProfileFieldDefinition = z.infer<typeof ProfileFieldDefinitionSchema>;

export const EmploymentIntervalSchema = z.object({
  startDate: z.coerce.date(),
  endDate: z.coerce.date().nullable(),
});
export type EmploymentInterval = z.infer<typeof EmploymentIntervalSchema>;

export const CandidatePreferencesSchema = z.object({
  recruiterDiscoverable: z.boolean().default(true),
  autoApplyEnabled: z.boolean().default(false),
  excludedEmployerDomains: z.array(z.string()).default([]),
  excludedEmployers: z.array(z.string()).default([]),
  excludedRoleTerms: z.array(z.string()).default([]),
  targetRoleFamilies: z.array(z.string()).default([]),
  allowedEmploymentTypes: z.array(z.string()).default([]),
  preferredLocations: z.array(z.string()).default([]),
  preferredModes: z.array(z.enum(["remote", "hybrid", "onsite"])).default([]),
  minimumSalaryUsd: z.number().nonnegative().nullable().default(null),
  willingToRelocate: z.boolean().nullable().default(null),
  noticeDays: z.number().int().nonnegative().nullable().default(null),
  voluntaryDemographicDefault: z
    .enum(["decline", "profile_value", "unanswered"])
    .default("decline"),
});
export type CandidatePreferences = z.infer<typeof CandidatePreferencesSchema>;

export const JobStatusSchema = z.enum(["active", "closed", "unknown"]);
export const JobSnapshotSchema = z.object({
  id: z.string(),
  cycleId: z.string(),
  portalId: z.string(),
  externalId: z.string().nullable(),
  canonicalUrl: z.string().url(),
  employerName: z.string().min(1),
  employerDomain: z.string().nullable(),
  title: z.string().min(1),
  locationText: z.string().nullable(),
  descriptionText: z.string(),
  status: JobStatusSchema,
  discoveredAt: z.coerce.date(),
  fingerprint: z.string(),
});
export type JobSnapshot = z.infer<typeof JobSnapshotSchema>;

export const NormalizedRequirementSchema = z.object({
  fieldKey: z.string(),
  operator: z.enum(["eq", "in", "contains", "gte", "lte", "between", "exists"]),
  value: z.unknown(),
  sourceText: z.string().max(500),
  confidence: z.number().min(0).max(1),
  extractor: z.enum(["deterministic", "ai"]),
});
export type NormalizedRequirement = z.infer<typeof NormalizedRequirementSchema>;

export const ApplicationStatusSchema = z.enum([
  "queued",
  "in_progress",
  "submitted",
  "skipped_ineligible",
  "skipped_policy",
  "skipped_duplicate",
  "blocked_captcha",
  "needs_human",
  "failed_transient",
  "failed_permanent",
  "portal_changed",
  "cancelled",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const ApplicationQueueItemSchema = z.object({
  id: z.string(),
  candidateId: z.string(),
  queueMode: z.enum(["shared", "personal"]),
  jobSnapshotId: z.string(),
  portalId: z.string(),
  blueprintId: z.string().nullable(),
  answerSetId: z.string().nullable(),
  idempotencyKey: z.string(),
  priority: z.number(),
  attempt: z.number().int().nonnegative(),
  notBefore: z.coerce.date(),
  deadlineMs: z.number().int().positive().max(600_000).default(120_000),
});
export type ApplicationQueueItem = z.infer<typeof ApplicationQueueItemSchema>;

export const VerificationCategorySchema = z.enum([
  "identity",
  "address",
  "education",
  "employment",
  "certification",
  "work_authorization",
  "other",
]);
export type VerificationCategory = z.infer<typeof VerificationCategorySchema>;

export const VerificationTicketStatusSchema = z.enum([
  "draft",
  "payment_unavailable",
  "awaiting_payment",
  "awaiting_consent",
  "assigned",
  "in_review",
  "needs_information",
  "completed_verified",
  "completed_discrepancy",
  "completed_unable",
  "cancelled",
  "refund_pending",
  "refunded",
]);
export type VerificationTicketStatus = z.infer<typeof VerificationTicketStatusSchema>;

export const VerificationOutcomeSchema = z.enum(["verified", "discrepancy", "unable_to_verify"]);
export type VerificationOutcome = z.infer<typeof VerificationOutcomeSchema>;

export interface CandidateRankInput {
  candidateId: string;
  keywordScore: number;
  structuredMatchScore: number;
  currentVerificationRatio: number;
  lastRecruiterContactAt: Date | null;
}

export interface CandidateRankResult extends CandidateRankInput {
  score: number;
  reasons: string[];
}
