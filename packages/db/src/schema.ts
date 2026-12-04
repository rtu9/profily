import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// --- Better Auth Tables ---
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  idToken: text("id_token"),
  password: text("password"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// --- Core Identity and Tenant Tables ---
export const identities = pgTable("identities", {
  id: text("id").primaryKey(),
  authUserId: text("auth_user_id")
    .unique()
    .references(() => user.id, { onDelete: "set null" }),
  googleSubject: text("google_subject").unique(),
  displayEmail: text("display_email").notNull(),
  normalizedEmail: text("normalized_email").notNull().unique(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  persona: text("persona"),
  normalizedMobile: text("normalized_mobile"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const adminRoles = pgTable("admin_roles", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  permissionsText: text("permissions_text").notNull().default("[]"),
  systemOwner: boolean("system_owner").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const adminMemberships = pgTable("admin_memberships", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  roleId: text("role_id")
    .notNull()
    .references(() => adminRoles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey(),
  action: text("action").notNull(),
  actorIdentityId: text("actor_identity_id"),
  targetType: text("target_type"),
  targetId: text("target_id"),
  metadata: text("metadata"),
  ipAddress: text("ip_address"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const appSettings = pgTable("app_settings", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  valueText: text("value_text").notNull(),
  valueType: text("value_type").notNull().default("string"),
  isSecret: boolean("is_secret").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// --- Outreach Automation Tables (M2-M6) ---
export const gmailConnections = pgTable("gmail_connections", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  googleSubject: text("google_subject").notNull(),
  encryptedRefreshToken: text("encrypted_refresh_token").notNull(),
  scopes: text("scopes").notNull(),
  status: text("status").notNull().default("connected"),
  lastConnectedAt: timestamp("last_connected_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userPromptContexts = pgTable("user_prompt_contexts", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .unique()
    .references(() => identities.id, { onDelete: "cascade" }),
  instructionsMarkdown: text("instructions_markdown").notNull(),
  contextText: text("context_text").notNull(),
  timezone: text("timezone").notNull().default("UTC"),
  automationEnabled: boolean("automation_enabled").notNull().default(false),
  version: integer("version").notNull().default(1),
  nextEligibleRunAt: timestamp("next_eligible_run_at"),
  lastRunAt: timestamp("last_run_at"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userPromptContextVersions = pgTable("user_prompt_context_versions", {
  id: text("id").primaryKey(),
  userPromptContextId: text("user_prompt_context_id")
    .notNull()
    .references(() => userPromptContexts.id, { onDelete: "cascade" }),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  instructionsMarkdown: text("instructions_markdown").notNull(),
  contextText: text("context_text").notNull(),
  version: integer("version").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const outreachRuns = pgTable("outreach_runs", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("queued"),
  stage: text("stage").notNull().default("init"),
  leaseToken: text("lease_token"),
  leaseExpiresAt: timestamp("lease_expires_at"),
  attemptCount: integer("attempt_count").notNull().default(0),
  checkpointData: text("checkpoint_data"),
  deadLetteredAt: timestamp("dead_lettered_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const outreachContacts = pgTable("outreach_contacts", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  runId: text("run_id").references(() => outreachRuns.id, { onDelete: "set null" }),
  email: text("email").notNull(),
  name: text("name"),
  domain: text("domain"),
  evidenceExcerpt: text("evidence_excerpt"),
  evidenceUrl: text("evidence_url"),
  sourceType: text("source_type"),
  status: text("status").notNull().default("discovered"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const outreachDrafts = pgTable("outreach_drafts", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  runId: text("run_id").references(() => outreachRuns.id, { onDelete: "set null" }),
  contactId: text("contact_id").references(() => outreachContacts.id, { onDelete: "set null" }),
  subject: text("subject").notNull(),
  bodyText: text("body_text").notNull(),
  status: text("status").notNull().default("drafted"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sendLedger = pgTable("send_ledger", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  draftId: text("draft_id").references(() => outreachDrafts.id, { onDelete: "set null" }),
  recipientEmail: text("recipient_email").notNull(),
  subjectHash: text("subject_hash").notNull(),
  contentHash: text("content_hash"),
  gmailMessageId: text("gmail_message_id"),
  status: text("status").notNull().default("pending"),
  errorMessage: text("error_message"),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  attemptCount: integer("attempt_count").notNull().default(0),
  lastAttemptAt: timestamp("last_attempt_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sendQuotas = pgTable("send_quotas", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  researchSessionsCount: integer("research_sessions_count").notNull().default(0),
  sendsCount: integer("sends_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const quotaReservations = pgTable("quota_reservations", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  reservationType: text("reservation_type").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  status: text("status").notNull().default("reserved"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const suppressions = pgTable("suppressions", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  email: text("email"),
  domain: text("domain"),
  reason: text("reason").notNull().default("opt_out"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// --- Preserved Deferred Tables (Historical / Future Capabilities) ---
export const profileFieldDefinitions = pgTable("profile_field_definitions", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  state: text("state").notNull().default("enabled"),
  type: text("type").notNull().default("text"),
  visibility: text("visibility").notNull().default("private"),
  allowRecruiterFilter: boolean("allow_recruiter_filter").notNull().default(false),
  allowJobMatching: boolean("allow_job_matching").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(10),
  optionsText: text("options_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const candidateProfiles = pgTable("candidate_profiles", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .unique()
    .references(() => identities.id, { onDelete: "cascade" }),
  headline: text("headline"),
  summary: text("summary"),
  resumePdfUrl: text("resume_pdf_url"),
  recruiterDiscoverable: boolean("recruiter_discoverable").notNull().default(true),
  autoApplyEnabled: boolean("auto_apply_enabled").notNull().default(false),
  profileVersion: integer("profile_version").notNull().default(1),
  lastApplicationAt: timestamp("last_application_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const candidateFieldValues = pgTable("candidate_field_values", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  fieldDefinitionId: text("field_definition_id")
    .notNull()
    .references(() => profileFieldDefinitions.id, { onDelete: "cascade" }),
  valueText: text("value_text").notNull(),
  valueHash: text("value_hash").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const candidateEmployments = pgTable("candidate_employments", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  organization: text("organization"),
  organizationDomain: text("organization_domain"),
  company: text("company"),
  title: text("title"),
  roleTitle: text("role_title"),
  employmentType: text("employment_type"),
  locationText: text("location_text"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  isCurrent: boolean("is_current").notNull().default(false),
  bulletsText: text("bullets_text"),
  technologiesText: text("technologies_text"),
  evidencePdfUrl: text("evidence_pdf_url"),
  description: text("description"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const candidateEducations = pgTable("candidate_educations", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  institution: text("institution").notNull(),
  qualification: text("qualification"),
  degree: text("degree"),
  fieldOfStudy: text("field_of_study"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  scoreText: text("score_text"),
  locationText: text("location_text"),
  evidenceLinksText: text("evidence_links_text"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const candidateDocumentLinks = pgTable("candidate_document_links", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  url: text("url").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const candidatePreferences = pgTable("candidate_preferences", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const recruiterProfiles = pgTable("recruiter_profiles", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .unique()
    .references(() => identities.id, { onDelete: "cascade" }),
  organizationName: text("organization_name"),
  organizationDomain: text("organization_domain"),
  websiteUrl: text("website_url"),
  approvalStatus: text("approval_status").notNull().default("pending"),
  approvalNotes: text("approval_notes"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const recruiterContacts = pgTable("recruiter_contacts", {
  id: text("id").primaryKey(),
  recruiterId: text("recruiter_id")
    .notNull()
    .references(() => recruiterProfiles.id, { onDelete: "cascade" }),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  contactedAt: timestamp("contacted_at").defaultNow().notNull(),
});

export const recruiterCandidateBlacklists = pgTable("recruiter_candidate_blacklists", {
  id: text("id").primaryKey(),
  recruiterId: text("recruiter_id")
    .notNull()
    .references(() => recruiterProfiles.id, { onDelete: "cascade" }),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const verifierProfiles = pgTable("verifier_profiles", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .unique()
    .references(() => identities.id, { onDelete: "cascade" }),
  headline: text("headline"),
  organizationName: text("organization_name"),
  supportedLocationsText: text("supported_locations_text"),
  supportedCategoriesText: text("supported_categories_text"),
  approvalStatus: text("approval_status").notNull().default("pending"),
  payoutProvider: text("payout_provider").notNull().default("razorpayx"),
  externalPayoutRecipientId: text("external_payout_recipient_id"),
  payoutRecipientStatus: text("payout_recipient_status").notNull().default("not_configured"),
  payoutCountry: text("payout_country"),
  payoutCurrency: text("payout_currency"),
  payoutRecipientUpdatedAt: timestamp("payout_recipient_updated_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verifierOfferings = pgTable("verifier_offerings", {
  id: text("id").primaryKey(),
  verifierId: text("verifier_id")
    .notNull()
    .references(() => verifierProfiles.id, { onDelete: "cascade" }),
  fieldDefinitionId: text("field_definition_id").references(() => profileFieldDefinitions.id, {
    onDelete: "cascade",
  }),
  key: text("key"),
  displayName: text("display_name"),
  description: text("description"),
  supportedLocationsText: text("supported_locations_text"),
  supportedCategoriesText: text("supported_categories_text"),
  unitPriceMinor: integer("unit_price_minor").default(0),
  currency: text("currency").default("INR"),
  slaHours: integer("sla_hours"),
  rateMinorUnits: integer("rate_minor_units").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verificationCommissionPolicies = pgTable("verification_commission_policies", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  platformPercentage: integer("platform_percentage").notNull().default(15),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const verificationTickets = pgTable("verification_tickets", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id").references(() => candidateProfiles.id, { onDelete: "cascade" }),
  requesterIdentityId: text("requester_identity_id"),
  verifierId: text("verifier_id").references(() => verifierProfiles.id, { onDelete: "set null" }),
  offeringId: text("offering_id"),
  commissionPolicyId: text("commission_policy_id"),
  status: text("status").notNull().default("draft"),
  categoriesText: text("categories_text"),
  quotedUnitAmountMinor: integer("quoted_unit_amount_minor"),
  quotedQuantity: integer("quoted_quantity"),
  verifierSubtotalMinor: integer("verifier_subtotal_minor"),
  commissionBps: integer("commission_bps"),
  commissionFixedMinor: integer("commission_fixed_minor"),
  commissionAmountMinor: integer("commission_amount_minor"),
  verifierPayableMinor: integer("verifier_payable_minor"),
  totalBeforeTaxMinor: integer("total_before_tax_minor"),
  quotedCurrency: text("quoted_currency"),
  quoteExpiresAt: timestamp("quote_expires_at"),
  deadlineAt: timestamp("deadline_at"),
  consentedAt: timestamp("consented_at"),
  closedAt: timestamp("closed_at"),
  accessRevokedAt: timestamp("access_revoked_at"),
  paymentReferenceId: text("payment_reference_id"),
  paymentStatus: text("payment_status").notNull().default("not_started"),
  providerCheckoutSessionId: text("provider_checkout_session_id"),
  providerPaymentId: text("provider_payment_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verificationTicketCandidates = pgTable("verification_ticket_candidates", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => verificationTickets.id, { onDelete: "cascade" }),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  consentStatus: text("consent_status").notNull().default("pending"),
  consentedAt: timestamp("consented_at"),
  consentWithdrawnAt: timestamp("consent_withdrawn_at"),
  verificationStatus: text("verification_status").notNull().default("pending"),
  outcomeReason: text("outcome_reason"),
  completedAt: timestamp("completed_at"),
  baseAmountMinor: integer("base_amount_minor"),
  commissionAmountMinor: integer("commission_amount_minor"),
  verifierPayableMinor: integer("verifier_payable_minor"),
  refundAmountMinor: integer("refund_amount_minor").notNull().default(0),
  financialStatus: text("financial_status").notNull().default("quoted"),
  verifierPayableStatus: text("verifier_payable_status").notNull().default("not_earned"),
  verifierPayableEarnedAt: timestamp("verifier_payable_earned_at"),
});

export const verificationClaims = pgTable("verification_claims", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => verificationTickets.id, { onDelete: "cascade" }),
  verifierId: text("verifier_id")
    .notNull()
    .references(() => verifierProfiles.id, { onDelete: "cascade" }),
  claimedAt: timestamp("claimed_at").defaultNow().notNull(),
});

export const verificationAttestations = pgTable("verification_attestations", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id"),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  fieldDefinitionId: text("field_definition_id").references(() => profileFieldDefinitions.id, {
    onDelete: "cascade",
  }),
  fieldKey: text("field_key"),
  verifierId: text("verifier_id").references(() => verifierProfiles.id, { onDelete: "set null" }),
  verifiedValueHash: text("verified_value_hash"),
  verifiedValueSnapshot: text("verified_value_snapshot"),
  outcome: text("outcome"),
  reason: text("reason"),
  sourceMethod: text("source_method"),
  verifiedAt: timestamp("verified_at").defaultNow().notNull(),
  freshnessDays: integer("freshness_days").notNull().default(90),
  staleAt: timestamp("stale_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const verifierPayouts = pgTable("verifier_payouts", {
  id: text("id").primaryKey(),
  verifierId: text("verifier_id")
    .notNull()
    .references(() => verifierProfiles.id, { onDelete: "cascade" }),
  amountMinorUnits: integer("amount_minor_units").notNull(),
  currency: text("currency").notNull().default("INR"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const verifierPayoutLines = pgTable("verifier_payout_lines", {
  id: text("id").primaryKey(),
  payoutId: text("payout_id")
    .notNull()
    .references(() => verifierPayouts.id, { onDelete: "cascade" }),
  ticketId: text("ticket_id").references(() => verificationTickets.id, { onDelete: "set null" }),
  amountMinorUnits: integer("amount_minor_units").notNull(),
});

export const verifierBalanceAdjustments = pgTable("verifier_balance_adjustments", {
  id: text("id").primaryKey(),
  verifierId: text("verifier_id")
    .notNull()
    .references(() => verifierProfiles.id, { onDelete: "cascade" }),
  amountMinorUnits: integer("amount_minor_units").notNull(),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const portals = pgTable("portals", {
  id: text("id").primaryKey(),
  name: text("name"),
  domain: text("domain"),
  displayName: text("display_name"),
  baseUrl: text("base_url"),
  status: text("status").notNull().default("active"),
  healthStatus: text("health_status").notNull().default("unknown"),
  automationCapabilitiesText: text("automation_capabilities_text"),
  policyNotes: text("policy_notes"),
  policyReviewedAt: timestamp("policy_reviewed_at"),
  enabled: boolean("enabled").notNull().default(true),
  circuitOpenedAt: timestamp("circuit_opened_at"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const discoveryCycles = pgTable("discovery_cycles", {
  id: text("id").primaryKey(),
  portalId: text("portal_id").references(() => portals.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  startedAt: timestamp("started_at").defaultNow(),
  frozenAt: timestamp("frozen_at"),
  completedAt: timestamp("completed_at"),
  statsText: text("stats_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const jobSnapshots = pgTable("job_snapshots", {
  id: text("id").primaryKey(),
  cycleId: text("cycle_id").references(() => discoveryCycles.id, { onDelete: "cascade" }),
  portalId: text("portal_id").references(() => portals.id, { onDelete: "cascade" }),
  externalId: text("external_id"),
  canonicalUrl: text("canonical_url"),
  employerName: text("employer_name"),
  title: text("title").notNull(),
  organization: text("organization"),
  description: text("description"),
  descriptionText: text("description_text"),
  fingerprint: text("fingerprint"),
  location: text("location"),
  remotePolicy: text("remote_policy"),
  remoteType: text("remote_type"),
  summary: text("summary"),
  rawPayloadText: text("raw_payload_text"),
  url: text("url"),
  firstSeenAt: timestamp("first_seen_at").defaultNow(),
  lastSeenAt: timestamp("last_seen_at").defaultNow(),
  lostAt: timestamp("lost_at"),
  staleCount: integer("stale_count").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const jobRequirements = pgTable("job_requirements", {
  id: text("id").primaryKey(),
  jobSnapshotId: text("job_snapshot_id")
    .notNull()
    .references(() => jobSnapshots.id, { onDelete: "cascade" }),
  requirementText: text("requirement_text").notNull(),
});

export const applicationBlueprints = pgTable("application_blueprints", {
  id: text("id").primaryKey(),
  portalId: text("portal_id")
    .notNull()
    .references(() => portals.id, { onDelete: "cascade" }),
  jobSnapshotId: text("job_snapshot_id").references(() => jobSnapshots.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const blueprintFields = pgTable("blueprint_fields", {
  id: text("id").primaryKey(),
  blueprintId: text("blueprint_id")
    .notNull()
    .references(() => applicationBlueprints.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  fieldType: text("field_type").notNull().default("text"),
  required: boolean("required").notNull().default(false),
});

export const blueprintQuestions = pgTable("blueprint_questions", {
  id: text("id").primaryKey(),
  blueprintId: text("blueprint_id")
    .notNull()
    .references(() => applicationBlueprints.id, { onDelete: "cascade" }),
  questionText: text("question_text").notNull(),
  questionType: text("question_type").notNull().default("text"),
});

export const answerSets = pgTable("answer_sets", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  blueprintId: text("blueprint_id")
    .notNull()
    .references(() => applicationBlueprints.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const generatedAnswers = pgTable("generated_answers", {
  id: text("id").primaryKey(),
  answerSetId: text("answer_set_id")
    .notNull()
    .references(() => answerSets.id, { onDelete: "cascade" }),
  questionText: text("question_text").notNull(),
  answerText: text("answer_text").notNull(),
});

export const applicationLedger = pgTable("application_ledger", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  jobSnapshotId: text("job_snapshot_id")
    .notNull()
    .references(() => jobSnapshots.id, { onDelete: "cascade" }),
  idempotencyKey: text("idempotency_key"),
  status: text("status").notNull().default("submitted"),
  submittedAt: timestamp("submitted_at"),
  attemptedAt: timestamp("attempted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const applicationQueueItems = pgTable("application_queue_items", {
  id: text("id").primaryKey(),
  candidateId: text("candidate_id")
    .notNull()
    .references(() => candidateProfiles.id, { onDelete: "cascade" }),
  jobSnapshotId: text("job_snapshot_id")
    .notNull()
    .references(() => jobSnapshots.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("queued"),
  priority: integer("priority").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const portalCredentials = pgTable("portal_credentials", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  portalId: text("portal_id")
    .notNull()
    .references(() => portals.id, { onDelete: "cascade" }),
  encryptedCredentials: text("encrypted_credentials").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const planDefinitions = pgTable("plan_definitions", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  audience: text("audience").notNull().default("candidate"),
  displayName: text("display_name").notNull().default(""),
  name: text("name"),
  slug: text("slug"),
  description: text("description"),
  state: text("state").notNull().default("disabled"),
  isDefault: boolean("is_default").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const planVersions = pgTable("plan_versions", {
  id: text("id").primaryKey(),
  planId: text("plan_id")
    .notNull()
    .references(() => planDefinitions.id, { onDelete: "cascade" }),
  planDefinitionId: text("plan_definition_id").references(() => planDefinitions.id, {
    onDelete: "cascade",
  }),
  version: integer("version").notNull().default(1),
  versionNumber: integer("version_number").notNull().default(1),
  billingMode: text("billing_mode").notNull().default("free"),
  amountMinor: integer("amount_minor").notNull().default(0),
  amountMinorUnits: integer("amount_minor_units").default(0),
  currency: text("currency").notNull().default("INR"),
  intervalUnit: text("interval_unit"),
  intervalCount: integer("interval_count"),
  billingCadence: text("billing_cadence").default("month"),
  trialPeriodDays: integer("trial_period_days").notNull().default(0),
  accessDurationDays: integer("access_duration_days"),
  entitlementsText: text("entitlements_text").notNull().default("{}"),
  provider: text("provider").notNull().default("razorpay"),
  externalProductId: text("external_product_id"),
  providerSyncStatus: text("provider_sync_status").notNull().default("not_required"),
  providerSyncError: text("provider_sync_error"),
  purchasableAt: timestamp("purchasable_at"),
  retiredAt: timestamp("retired_at"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const entitlementGrants = pgTable("entitlement_grants", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  featureKey: text("feature_key").notNull(),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const paymentCapabilityApprovals = pgTable("payment_capability_approvals", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  capability: text("capability").notNull(),
  approved: boolean("approved").notNull().default(false),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const paymentCustomers = pgTable("payment_customers", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  externalCustomerId: text("external_customer_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const paymentRecords = pgTable("payment_records", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  externalPaymentId: text("external_payment_id").notNull().unique(),
  amountMinorUnits: integer("amount_minor_units").notNull(),
  currency: text("currency").notNull().default("INR"),
  status: text("status").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const refundRecords = pgTable("refund_records", {
  id: text("id").primaryKey(),
  paymentRecordId: text("payment_record_id")
    .notNull()
    .references(() => paymentRecords.id, { onDelete: "cascade" }),
  externalRefundId: text("external_refund_id").notNull().unique(),
  amountMinorUnits: integer("amount_minor_units").notNull(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const verificationRefundRequests = pgTable("verification_refund_requests", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => verificationTickets.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const disputeRecords = pgTable("dispute_records", {
  id: text("id").primaryKey(),
  paymentRecordId: text("payment_record_id")
    .notNull()
    .references(() => paymentRecords.id, { onDelete: "cascade" }),
  externalDisputeId: text("external_dispute_id").notNull().unique(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const subscriptionRecords = pgTable("subscription_records", {
  id: text("id").primaryKey(),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  planVersionId: text("plan_version_id")
    .notNull()
    .references(() => planVersions.id, { onDelete: "cascade" }),
  externalSubscriptionId: text("external_subscription_id").notNull().unique(),
  status: text("status").notNull(),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const couponDefinitions = pgTable("coupon_definitions", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  discountType: text("discount_type").notNull(),
  discountValue: integer("discount_value").notNull(),
  active: boolean("active").notNull().default(true),
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const couponReservations = pgTable("coupon_reservations", {
  id: text("id").primaryKey(),
  couponDefinitionId: text("coupon_definition_id")
    .notNull()
    .references(() => couponDefinitions.id, { onDelete: "cascade" }),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  status: text("status").notNull().default("reserved"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const couponRedemptions = pgTable("coupon_redemptions", {
  id: text("id").primaryKey(),
  couponDefinitionId: text("coupon_definition_id")
    .notNull()
    .references(() => couponDefinitions.id, { onDelete: "cascade" }),
  identityId: text("identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  paymentRecordId: text("payment_record_id").references(() => paymentRecords.id, {
    onDelete: "set null",
  }),
  redeemedAt: timestamp("redeemed_at").defaultNow().notNull(),
});

export const webhookReceipts = pgTable("webhook_receipts", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  eventId: text("event_id").notNull().unique(),
  eventType: text("event_type").notNull(),
  payloadHash: text("payload_hash").notNull(),
  processedAt: timestamp("processed_at").defaultNow().notNull(),
});

export const reports = pgTable("reports", {
  id: text("id").primaryKey(),
  reporterIdentityId: text("reporter_identity_id")
    .notNull()
    .references(() => identities.id, { onDelete: "cascade" }),
  subjectIdentityId: text("subject_identity_id").references(() => identities.id, {
    onDelete: "set null",
  }),
  reason: text("reason").notNull(),
  details: text("details"),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const integrationCredentials = pgTable("integration_credentials", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull().unique(),
  encryptedData: text("encrypted_data").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const dodoTestOrders = pgTable("dodo_test_orders", {
  id: text("id").primaryKey(),
  identityId: text("identity_id").notNull().references(() => identities.id),
  idempotencyKey: text("idempotency_key").notNull(),
  customerId: text("customer_id").notNull(),
  productId: text("product_id").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  currency: text("currency").notNull(),
  status: text("status", {
    enum: ["starting", "checkout_created", "uncertain", "paid"],
  }).notNull(),
  checkoutSessionId: text("checkout_session_id").unique(),
  checkoutUrl: text("checkout_url"),
  paymentId: text("payment_id").unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, table => [uniqueIndex("dodo_test_orders_identity_key").on(table.identityId, table.idempotencyKey)]);

export const dodoTestWebhookLedger = pgTable("dodo_test_webhook_ledger", {
  id: text("id").primaryKey(),
  bodyHash: text("body_hash").notNull(),
  eventType: text("event_type").notNull(),
  outcome: text("outcome", { enum: ["review", "matched"] }).notNull(),
  orderId: text("order_id").references(() => dodoTestOrders.id),
  receivedAt: timestamp("received_at").defaultNow().notNull(),
});
