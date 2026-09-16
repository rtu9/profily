BEGIN TRY

BEGIN TRAN;

-- CreateSchema
IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'dbo') EXEC sp_executesql N'CREATE SCHEMA [dbo];';

-- CreateTable
CREATE TABLE [dbo].[Identity] (
    [id] NVARCHAR(1000) NOT NULL,
    [googleSubject] NVARCHAR(255) NOT NULL,
    [normalizedEmail] NVARCHAR(320) NOT NULL,
    [displayEmail] NVARCHAR(320) NOT NULL,
    [displayName] NVARCHAR(200),
    [avatarUrl] NVARCHAR(1200),
    [normalizedMobile] NVARCHAR(32),
    [persona] NVARCHAR(32),
    [status] NVARCHAR(32) NOT NULL CONSTRAINT [Identity_status_df] DEFAULT 'active',
    [deletionRequestedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Identity_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Identity_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Identity_googleSubject_key] UNIQUE NONCLUSTERED ([googleSubject]),
    CONSTRAINT [Identity_normalizedEmail_key] UNIQUE NONCLUSTERED ([normalizedEmail])
);

-- CreateTable
CREATE TABLE [dbo].[OAuthCredential] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(32) NOT NULL CONSTRAINT [OAuthCredential_provider_df] DEFAULT 'google',
    [encryptedRefreshToken] NVARCHAR(max) NOT NULL,
    [grantedScopes] NVARCHAR(2000) NOT NULL,
    [tokenVersion] INT NOT NULL CONSTRAINT [OAuthCredential_tokenVersion_df] DEFAULT 1,
    [revokedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [OAuthCredential_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [OAuthCredential_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [OAuthCredential_identityId_key] UNIQUE NONCLUSTERED ([identityId])
);

-- CreateTable
CREATE TABLE [dbo].[Session] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [tokenHash] NVARCHAR(128) NOT NULL,
    [expiresAt] DATETIME2 NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Session_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [lastSeenAt] DATETIME2 NOT NULL CONSTRAINT [Session_lastSeenAt_df] DEFAULT CURRENT_TIMESTAMP,
    [revokedAt] DATETIME2,
    CONSTRAINT [Session_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Session_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[AdminRole] (
    [id] NVARCHAR(1000) NOT NULL,
    [name] NVARCHAR(100) NOT NULL,
    [permissionsText] NVARCHAR(max) NOT NULL,
    [systemOwner] BIT NOT NULL CONSTRAINT [AdminRole_systemOwner_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AdminRole_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [AdminRole_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AdminRole_name_key] UNIQUE NONCLUSTERED ([name])
);

-- CreateTable
CREATE TABLE [dbo].[AdminMembership] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [roleId] NVARCHAR(1000) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AdminMembership_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [AdminMembership_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AdminMembership_identityId_roleId_key] UNIQUE NONCLUSTERED ([identityId],[roleId])
);

-- CreateTable
CREATE TABLE [dbo].[AuditLog] (
    [id] NVARCHAR(1000) NOT NULL,
    [actorIdentityId] NVARCHAR(191),
    [action] NVARCHAR(160) NOT NULL,
    [entityType] NVARCHAR(80) NOT NULL,
    [entityId] NVARCHAR(191),
    [metadataText] NVARCHAR(max),
    [requestId] NVARCHAR(120),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AuditLog_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [AuditLog_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ProfileFieldDefinition] (
    [id] NVARCHAR(1000) NOT NULL,
    [key] NVARCHAR(160) NOT NULL,
    [label] NVARCHAR(120) NOT NULL,
    [description] NVARCHAR(600),
    [state] NVARCHAR(20) NOT NULL,
    [type] NVARCHAR(32) NOT NULL,
    [visibility] NVARCHAR(40) NOT NULL,
    [maxLength] INT,
    [minNumber] FLOAT(53),
    [maxNumber] FLOAT(53),
    [pattern] NVARCHAR(300),
    [optionsText] NVARCHAR(max),
    [verificationCategory] NVARCHAR(80),
    [allowRecruiterFilter] BIT NOT NULL CONSTRAINT [ProfileFieldDefinition_allowRecruiterFilter_df] DEFAULT 0,
    [allowJobMatching] BIT NOT NULL CONSTRAINT [ProfileFieldDefinition_allowJobMatching_df] DEFAULT 0,
    [sortOrder] INT NOT NULL CONSTRAINT [ProfileFieldDefinition_sortOrder_df] DEFAULT 0,
    [schemaVersion] INT NOT NULL CONSTRAINT [ProfileFieldDefinition_schemaVersion_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ProfileFieldDefinition_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ProfileFieldDefinition_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ProfileFieldDefinition_key_key] UNIQUE NONCLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[CandidateProfile] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [headline] NVARCHAR(240),
    [summary] NVARCHAR(4000),
    [resumePdfUrl] NVARCHAR(1600),
    [recruiterDiscoverable] BIT NOT NULL CONSTRAINT [CandidateProfile_recruiterDiscoverable_df] DEFAULT 1,
    [autoApplyEnabled] BIT NOT NULL CONSTRAINT [CandidateProfile_autoApplyEnabled_df] DEFAULT 0,
    [profileVersion] INT NOT NULL CONSTRAINT [CandidateProfile_profileVersion_df] DEFAULT 1,
    [lastApplicationAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CandidateProfile_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CandidateProfile_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CandidateProfile_identityId_key] UNIQUE NONCLUSTERED ([identityId])
);

-- CreateTable
CREATE TABLE [dbo].[CandidateFieldValue] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [fieldDefinitionId] NVARCHAR(1000) NOT NULL,
    [valueText] NVARCHAR(max) NOT NULL,
    [valueHash] NVARCHAR(128) NOT NULL,
    [version] INT NOT NULL CONSTRAINT [CandidateFieldValue_version_df] DEFAULT 1,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CandidateFieldValue_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CandidateFieldValue_candidateId_fieldDefinitionId_key] UNIQUE NONCLUSTERED ([candidateId],[fieldDefinitionId])
);

-- CreateTable
CREATE TABLE [dbo].[CandidateEmployment] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [organization] NVARCHAR(300) NOT NULL,
    [organizationDomain] NVARCHAR(255),
    [roleTitle] NVARCHAR(240) NOT NULL,
    [employmentType] NVARCHAR(80),
    [locationText] NVARCHAR(300),
    [startDate] DATETIME2 NOT NULL,
    [endDate] DATETIME2,
    [isCurrent] BIT NOT NULL CONSTRAINT [CandidateEmployment_isCurrent_df] DEFAULT 0,
    [bulletsText] NVARCHAR(max),
    [technologiesText] NVARCHAR(max),
    [evidencePdfUrl] NVARCHAR(1600),
    [version] INT NOT NULL CONSTRAINT [CandidateEmployment_version_df] DEFAULT 1,
    CONSTRAINT [CandidateEmployment_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CandidateEducation] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [institution] NVARCHAR(300) NOT NULL,
    [qualification] NVARCHAR(240) NOT NULL,
    [fieldOfStudy] NVARCHAR(240),
    [startDate] DATETIME2,
    [endDate] DATETIME2,
    [scoreText] NVARCHAR(100),
    [locationText] NVARCHAR(300),
    [evidenceLinksText] NVARCHAR(max),
    [version] INT NOT NULL CONSTRAINT [CandidateEducation_version_df] DEFAULT 1,
    CONSTRAINT [CandidateEducation_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CandidateDocumentLink] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [category] NVARCHAR(80) NOT NULL,
    [label] NVARCHAR(160) NOT NULL,
    [pdfUrl] NVARCHAR(1600) NOT NULL,
    [validatedAt] DATETIME2,
    [validationStatus] NVARCHAR(40) NOT NULL CONSTRAINT [CandidateDocumentLink_validationStatus_df] DEFAULT 'pending',
    [sha256] NVARCHAR(128),
    [byteLength] INT,
    [version] INT NOT NULL CONSTRAINT [CandidateDocumentLink_version_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CandidateDocumentLink_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CandidateDocumentLink_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[CandidatePreference] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [excludedEmployerDomainsText] NVARCHAR(max),
    [excludedEmployersText] NVARCHAR(max),
    [excludedRoleTermsText] NVARCHAR(max),
    [targetRoleFamiliesText] NVARCHAR(max),
    [allowedEmploymentTypesText] NVARCHAR(max),
    [preferredLocationsText] NVARCHAR(max),
    [preferredModesText] NVARCHAR(max),
    [minimumSalaryUsd] DECIMAL(18,2),
    [willingToRelocate] BIT,
    [noticeDays] INT,
    [voluntaryDemographicDefault] NVARCHAR(24) NOT NULL CONSTRAINT [CandidatePreference_voluntaryDemographicDefault_df] DEFAULT 'decline',
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CandidatePreference_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CandidatePreference_candidateId_key] UNIQUE NONCLUSTERED ([candidateId])
);

-- CreateTable
CREATE TABLE [dbo].[RecruiterProfile] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [organizationName] NVARCHAR(300),
    [organizationDomain] NVARCHAR(255),
    [websiteUrl] NVARCHAR(1200),
    [approvalStatus] NVARCHAR(24) NOT NULL CONSTRAINT [RecruiterProfile_approvalStatus_df] DEFAULT 'pending',
    [approvalNotes] NVARCHAR(2000),
    [approvedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RecruiterProfile_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [RecruiterProfile_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RecruiterProfile_identityId_key] UNIQUE NONCLUSTERED ([identityId])
);

-- CreateTable
CREATE TABLE [dbo].[RecruiterContact] (
    [id] NVARCHAR(1000) NOT NULL,
    [recruiterId] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [gmailThreadId] NVARCHAR(255),
    [gmailMessageId] NVARCHAR(255),
    [subject] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RecruiterContact_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [RecruiterContact_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[RecruiterCandidateBlacklist] (
    [id] NVARCHAR(1000) NOT NULL,
    [recruiterId] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [reason] NVARCHAR(600),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RecruiterCandidateBlacklist_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [RecruiterCandidateBlacklist_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RecruiterCandidateBlacklist_recruiterId_candidateId_key] UNIQUE NONCLUSTERED ([recruiterId],[candidateId])
);

-- CreateTable
CREATE TABLE [dbo].[VerifierProfile] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [organizationName] NVARCHAR(300) NOT NULL,
    [supportedLocationsText] NVARCHAR(max) NOT NULL,
    [supportedCategoriesText] NVARCHAR(max) NOT NULL,
    [approvalStatus] NVARCHAR(24) NOT NULL CONSTRAINT [VerifierProfile_approvalStatus_df] DEFAULT 'pending',
    [payoutProvider] NVARCHAR(24) NOT NULL CONSTRAINT [VerifierProfile_payoutProvider_df] DEFAULT 'dodo',
    [externalPayoutRecipientId] NVARCHAR(255),
    [payoutRecipientStatus] NVARCHAR(32) NOT NULL CONSTRAINT [VerifierProfile_payoutRecipientStatus_df] DEFAULT 'not_configured',
    [payoutCountry] NVARCHAR(2),
    [payoutCurrency] NVARCHAR(8),
    [payoutRecipientUpdatedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerifierProfile_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerifierProfile_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerifierProfile_identityId_key] UNIQUE NONCLUSTERED ([identityId])
);

-- CreateTable
CREATE TABLE [dbo].[VerifierOffering] (
    [id] NVARCHAR(1000) NOT NULL,
    [verifierId] NVARCHAR(1000) NOT NULL,
    [key] NVARCHAR(100) NOT NULL,
    [displayName] NVARCHAR(200) NOT NULL,
    [description] NVARCHAR(1200),
    [supportedLocationsText] NVARCHAR(max) NOT NULL,
    [supportedCategoriesText] NVARCHAR(max) NOT NULL,
    [unitPriceMinor] INT NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [slaHours] INT,
    [active] BIT NOT NULL CONSTRAINT [VerifierOffering_active_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerifierOffering_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerifierOffering_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerifierOffering_verifierId_key_key] UNIQUE NONCLUSTERED ([verifierId],[key])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationCommissionPolicy] (
    [id] NVARCHAR(1000) NOT NULL,
    [key] NVARCHAR(100) NOT NULL,
    [percentageBps] INT NOT NULL CONSTRAINT [VerificationCommissionPolicy_percentageBps_df] DEFAULT 0,
    [fixedMinor] INT NOT NULL CONSTRAINT [VerificationCommissionPolicy_fixedMinor_df] DEFAULT 0,
    [minimumMinor] INT,
    [maximumMinor] INT,
    [currency] NVARCHAR(8),
    [effectiveFrom] DATETIME2 NOT NULL CONSTRAINT [VerificationCommissionPolicy_effectiveFrom_df] DEFAULT CURRENT_TIMESTAMP,
    [effectiveUntil] DATETIME2,
    [enabled] BIT NOT NULL CONSTRAINT [VerificationCommissionPolicy_enabled_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerificationCommissionPolicy_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerificationCommissionPolicy_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerificationCommissionPolicy_key_key] UNIQUE NONCLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationTicket] (
    [id] NVARCHAR(1000) NOT NULL,
    [requesterIdentityId] NVARCHAR(191) NOT NULL,
    [verifierId] NVARCHAR(1000) NOT NULL,
    [status] NVARCHAR(40) NOT NULL CONSTRAINT [VerificationTicket_status_df] DEFAULT 'draft',
    [categoriesText] NVARCHAR(max) NOT NULL,
    [quotedUnitAmountMinor] INT,
    [quotedQuantity] INT,
    [verifierSubtotalMinor] INT,
    [commissionBps] INT,
    [commissionFixedMinor] INT,
    [commissionAmountMinor] INT,
    [verifierPayableMinor] INT,
    [totalBeforeTaxMinor] INT,
    [quotedCurrency] NVARCHAR(8),
    [quoteExpiresAt] DATETIME2,
    [commissionPolicyId] NVARCHAR(191),
    [offeringId] NVARCHAR(191),
    [deadlineAt] DATETIME2,
    [consentedAt] DATETIME2,
    [closedAt] DATETIME2,
    [accessRevokedAt] DATETIME2,
    [paymentReferenceId] NVARCHAR(191),
    [paymentStatus] NVARCHAR(40) NOT NULL CONSTRAINT [VerificationTicket_paymentStatus_df] DEFAULT 'not_started',
    [providerCheckoutSessionId] NVARCHAR(255),
    [providerPaymentId] NVARCHAR(255),
    [grossCollectedMinor] INT,
    [providerTaxMinor] INT,
    [providerFeeMinor] INT,
    [netReceivedMinor] INT,
    [verifierPayableStatus] NVARCHAR(32) NOT NULL CONSTRAINT [VerificationTicket_verifierPayableStatus_df] DEFAULT 'not_earned',
    [verifierPayableEarnedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerificationTicket_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerificationTicket_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationTicketCandidate] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketId] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [consentStatus] NVARCHAR(24) NOT NULL CONSTRAINT [VerificationTicketCandidate_consentStatus_df] DEFAULT 'pending',
    [consentedAt] DATETIME2,
    [consentWithdrawnAt] DATETIME2,
    [verificationStatus] NVARCHAR(32) NOT NULL CONSTRAINT [VerificationTicketCandidate_verificationStatus_df] DEFAULT 'pending',
    [outcomeReason] NVARCHAR(2000),
    [completedAt] DATETIME2,
    [baseAmountMinor] INT,
    [commissionAmountMinor] INT,
    [verifierPayableMinor] INT,
    [refundAmountMinor] INT NOT NULL CONSTRAINT [VerificationTicketCandidate_refundAmountMinor_df] DEFAULT 0,
    [financialStatus] NVARCHAR(32) NOT NULL CONSTRAINT [VerificationTicketCandidate_financialStatus_df] DEFAULT 'quoted',
    [verifierPayableStatus] NVARCHAR(32) NOT NULL CONSTRAINT [VerificationTicketCandidate_verifierPayableStatus_df] DEFAULT 'not_earned',
    [verifierPayableEarnedAt] DATETIME2,
    CONSTRAINT [VerificationTicketCandidate_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerificationTicketCandidate_ticketId_candidateId_key] UNIQUE NONCLUSTERED ([ticketId],[candidateId])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationClaim] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketId] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(191) NOT NULL,
    [category] NVARCHAR(80) NOT NULL,
    [sourceEntityType] NVARCHAR(80) NOT NULL,
    [sourceEntityId] NVARCHAR(191) NOT NULL,
    [fieldKey] NVARCHAR(160),
    [expectedValueHash] NVARCHAR(128),
    [evidenceUrl] NVARCHAR(1600),
    [status] NVARCHAR(40) NOT NULL CONSTRAINT [VerificationClaim_status_df] DEFAULT 'pending',
    [outcomeReason] NVARCHAR(2000),
    [sourceMethod] NVARCHAR(500),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerificationClaim_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationAttestation] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketId] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [verifierId] NVARCHAR(1000) NOT NULL,
    [fieldDefinitionId] NVARCHAR(1000),
    [fieldKey] NVARCHAR(160) NOT NULL,
    [verifiedValueHash] NVARCHAR(128) NOT NULL,
    [verifiedValueSnapshot] NVARCHAR(max) NOT NULL,
    [outcome] NVARCHAR(40) NOT NULL,
    [reason] NVARCHAR(2000),
    [sourceMethod] NVARCHAR(500),
    [verifiedAt] DATETIME2 NOT NULL CONSTRAINT [VerificationAttestation_verifiedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [freshnessDays] INT NOT NULL,
    [staleAt] DATETIME2,
    CONSTRAINT [VerificationAttestation_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[Portal] (
    [id] NVARCHAR(1000) NOT NULL,
    [domain] NVARCHAR(255) NOT NULL,
    [displayName] NVARCHAR(160) NOT NULL,
    [healthStatus] NVARCHAR(24) NOT NULL CONSTRAINT [Portal_healthStatus_df] DEFAULT 'unknown',
    [automationCapabilitiesText] NVARCHAR(max),
    [policyNotes] NVARCHAR(max),
    [policyReviewedAt] DATETIME2,
    [enabled] BIT NOT NULL CONSTRAINT [Portal_enabled_df] DEFAULT 0,
    [circuitOpenedAt] DATETIME2,
    [consecutiveFailures] INT NOT NULL CONSTRAINT [Portal_consecutiveFailures_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Portal_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [Portal_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [Portal_domain_key] UNIQUE NONCLUSTERED ([domain])
);

-- CreateTable
CREATE TABLE [dbo].[DiscoveryCycle] (
    [id] NVARCHAR(1000) NOT NULL,
    [status] NVARCHAR(32) NOT NULL CONSTRAINT [DiscoveryCycle_status_df] DEFAULT 'created',
    [startedAt] DATETIME2 NOT NULL CONSTRAINT [DiscoveryCycle_startedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [frozenAt] DATETIME2,
    [completedAt] DATETIME2,
    [statsText] NVARCHAR(max),
    CONSTRAINT [DiscoveryCycle_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[JobSnapshot] (
    [id] NVARCHAR(1000) NOT NULL,
    [cycleId] NVARCHAR(1000) NOT NULL,
    [portalId] NVARCHAR(1000) NOT NULL,
    [externalId] NVARCHAR(500),
    [canonicalUrl] NVARCHAR(1600) NOT NULL,
    [employerName] NVARCHAR(300) NOT NULL,
    [employerDomain] NVARCHAR(255),
    [title] NVARCHAR(300) NOT NULL,
    [locationText] NVARCHAR(500),
    [descriptionText] NVARCHAR(max) NOT NULL,
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [JobSnapshot_status_df] DEFAULT 'active',
    [fingerprint] NVARCHAR(128) NOT NULL,
    [discoveredAt] DATETIME2 NOT NULL CONSTRAINT [JobSnapshot_discoveredAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [JobSnapshot_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [JobSnapshot_cycleId_fingerprint_key] UNIQUE NONCLUSTERED ([cycleId],[fingerprint])
);

-- CreateTable
CREATE TABLE [dbo].[JobRequirement] (
    [id] NVARCHAR(1000) NOT NULL,
    [jobSnapshotId] NVARCHAR(1000) NOT NULL,
    [fieldKey] NVARCHAR(160) NOT NULL,
    [operator] NVARCHAR(24) NOT NULL,
    [valueText] NVARCHAR(max) NOT NULL,
    [sourceText] NVARCHAR(500) NOT NULL,
    [confidence] FLOAT(53) NOT NULL,
    [extractor] NVARCHAR(24) NOT NULL,
    CONSTRAINT [JobRequirement_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[ApplicationBlueprint] (
    [id] NVARCHAR(1000) NOT NULL,
    [portalId] NVARCHAR(1000) NOT NULL,
    [jobSnapshotId] NVARCHAR(1000) NOT NULL,
    [schemaFingerprint] NVARCHAR(128) NOT NULL,
    [version] INT NOT NULL CONSTRAINT [ApplicationBlueprint_version_df] DEFAULT 1,
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [ApplicationBlueprint_status_df] DEFAULT 'active',
    [discoveredAt] DATETIME2 NOT NULL CONSTRAINT [ApplicationBlueprint_discoveredAt_df] DEFAULT CURRENT_TIMESTAMP,
    [lastSuccessAt] DATETIME2,
    [blockedByCaptchaAt] DATETIME2,
    [flowText] NVARCHAR(max) NOT NULL,
    CONSTRAINT [ApplicationBlueprint_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ApplicationBlueprint_jobSnapshotId_version_key] UNIQUE NONCLUSTERED ([jobSnapshotId],[version])
);

-- CreateTable
CREATE TABLE [dbo].[BlueprintField] (
    [id] NVARCHAR(1000) NOT NULL,
    [blueprintId] NVARCHAR(1000) NOT NULL,
    [pageIndex] INT NOT NULL,
    [targetKey] NVARCHAR(300) NOT NULL,
    [selectorText] NVARCHAR(1000),
    [semanticText] NVARCHAR(1000),
    [inputKind] NVARCHAR(40) NOT NULL,
    [profileFieldKey] NVARCHAR(160),
    [required] BIT NOT NULL CONSTRAINT [BlueprintField_required_df] DEFAULT 0,
    [optionsText] NVARCHAR(max),
    [conditionalText] NVARCHAR(max),
    CONSTRAINT [BlueprintField_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[BlueprintQuestion] (
    [id] NVARCHAR(1000) NOT NULL,
    [blueprintId] NVARCHAR(1000) NOT NULL,
    [questionKey] NVARCHAR(300) NOT NULL,
    [promptText] NVARCHAR(4000) NOT NULL,
    [maxLength] INT,
    [answerPolicy] NVARCHAR(40) NOT NULL,
    [legalAttestation] BIT NOT NULL CONSTRAINT [BlueprintQuestion_legalAttestation_df] DEFAULT 0,
    CONSTRAINT [BlueprintQuestion_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [BlueprintQuestion_blueprintId_questionKey_key] UNIQUE NONCLUSTERED ([blueprintId],[questionKey])
);

-- CreateTable
CREATE TABLE [dbo].[AnswerSet] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(191),
    [jobSnapshotId] NVARCHAR(191) NOT NULL,
    [answerMode] NVARCHAR(32) NOT NULL,
    [modelName] NVARCHAR(200),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AnswerSet_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [AnswerSet_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[GeneratedAnswer] (
    [id] NVARCHAR(1000) NOT NULL,
    [answerSetId] NVARCHAR(1000) NOT NULL,
    [questionId] NVARCHAR(1000) NOT NULL,
    [text] NVARCHAR(max) NOT NULL,
    [source] NVARCHAR(32) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [GeneratedAnswer_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [GeneratedAnswer_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [GeneratedAnswer_answerSetId_questionId_key] UNIQUE NONCLUSTERED ([answerSetId],[questionId])
);

-- CreateTable
CREATE TABLE [dbo].[ApplicationLedger] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [jobSnapshotId] NVARCHAR(1000) NOT NULL,
    [idempotencyKey] NVARCHAR(400) NOT NULL,
    [status] NVARCHAR(40) NOT NULL,
    [answerMode] NVARCHAR(24),
    [attemptCount] INT NOT NULL CONSTRAINT [ApplicationLedger_attemptCount_df] DEFAULT 0,
    [attemptedAt] DATETIME2,
    [submittedAt] DATETIME2,
    [failureCode] NVARCHAR(100),
    [failureDetail] NVARCHAR(1500),
    [externalConfirmationId] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ApplicationLedger_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ApplicationLedger_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ApplicationLedger_idempotencyKey_key] UNIQUE NONCLUSTERED ([idempotencyKey])
);

-- CreateTable
CREATE TABLE [dbo].[ApplicationQueueItem] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [jobSnapshotId] NVARCHAR(1000) NOT NULL,
    [portalId] NVARCHAR(1000) NOT NULL,
    [blueprintId] NVARCHAR(1000),
    [answerSetId] NVARCHAR(1000),
    [queueMode] NVARCHAR(24) NOT NULL,
    [idempotencyKey] NVARCHAR(400) NOT NULL,
    [priority] INT NOT NULL CONSTRAINT [ApplicationQueueItem_priority_df] DEFAULT 100,
    [status] NVARCHAR(40) NOT NULL CONSTRAINT [ApplicationQueueItem_status_df] DEFAULT 'queued',
    [attempt] INT NOT NULL CONSTRAINT [ApplicationQueueItem_attempt_df] DEFAULT 0,
    [notBefore] DATETIME2 NOT NULL CONSTRAINT [ApplicationQueueItem_notBefore_df] DEFAULT CURRENT_TIMESTAMP,
    [deadlineMs] INT NOT NULL CONSTRAINT [ApplicationQueueItem_deadlineMs_df] DEFAULT 120000,
    [leaseId] NVARCHAR(191),
    [leaseExpiresAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [ApplicationQueueItem_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [ApplicationQueueItem_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [ApplicationQueueItem_idempotencyKey_key] UNIQUE NONCLUSTERED ([idempotencyKey])
);

-- CreateTable
CREATE TABLE [dbo].[PortalCredential] (
    [id] NVARCHAR(1000) NOT NULL,
    [candidateId] NVARCHAR(1000) NOT NULL,
    [portalId] NVARCHAR(1000) NOT NULL,
    [loginEmail] NVARCHAR(320) NOT NULL,
    [encryptedPassword] NVARCHAR(max),
    [credentialVersion] INT NOT NULL CONSTRAINT [PortalCredential_credentialVersion_df] DEFAULT 1,
    [lastSuccessfulLoginAt] DATETIME2,
    [disabledAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PortalCredential_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PortalCredential_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PortalCredential_candidateId_portalId_key] UNIQUE NONCLUSTERED ([candidateId],[portalId])
);

-- CreateTable
CREATE TABLE [dbo].[PlanDefinition] (
    [id] NVARCHAR(1000) NOT NULL,
    [key] NVARCHAR(80) NOT NULL,
    [audience] NVARCHAR(40) NOT NULL,
    [displayName] NVARCHAR(160) NOT NULL,
    [description] NVARCHAR(1200),
    [state] NVARCHAR(24) NOT NULL CONSTRAINT [PlanDefinition_state_df] DEFAULT 'disabled',
    [isDefault] BIT NOT NULL CONSTRAINT [PlanDefinition_isDefault_df] DEFAULT 0,
    [sortOrder] INT NOT NULL CONSTRAINT [PlanDefinition_sortOrder_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PlanDefinition_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PlanDefinition_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PlanDefinition_key_key] UNIQUE NONCLUSTERED ([key])
);

-- CreateTable
CREATE TABLE [dbo].[PlanVersion] (
    [id] NVARCHAR(1000) NOT NULL,
    [planId] NVARCHAR(1000) NOT NULL,
    [version] INT NOT NULL,
    [billingMode] NVARCHAR(24) NOT NULL,
    [amountMinor] INT NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [intervalUnit] NVARCHAR(16),
    [intervalCount] INT,
    [trialPeriodDays] INT NOT NULL CONSTRAINT [PlanVersion_trialPeriodDays_df] DEFAULT 0,
    [accessDurationDays] INT,
    [entitlementsText] NVARCHAR(max) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [PlanVersion_provider_df] DEFAULT 'dodo',
    [externalProductId] NVARCHAR(255),
    [providerSyncStatus] NVARCHAR(32) NOT NULL CONSTRAINT [PlanVersion_providerSyncStatus_df] DEFAULT 'not_required',
    [providerSyncError] NVARCHAR(1200),
    [purchasableAt] DATETIME2,
    [retiredAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PlanVersion_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PlanVersion_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PlanVersion_planId_version_key] UNIQUE NONCLUSTERED ([planId],[version])
);

-- CreateTable
CREATE TABLE [dbo].[EntitlementGrant] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(1000) NOT NULL,
    [planVersionId] NVARCHAR(1000) NOT NULL,
    [source] NVARCHAR(32) NOT NULL,
    [sourceReference] NVARCHAR(191),
    [dedupeKey] NVARCHAR(400) NOT NULL,
    [startsAt] DATETIME2 NOT NULL CONSTRAINT [EntitlementGrant_startsAt_df] DEFAULT CURRENT_TIMESTAMP,
    [endsAt] DATETIME2,
    [revokedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [EntitlementGrant_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [EntitlementGrant_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [EntitlementGrant_dedupeKey_key] UNIQUE NONCLUSTERED ([dedupeKey])
);

-- CreateTable
CREATE TABLE [dbo].[PaymentCapabilityApproval] (
    [id] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [PaymentCapabilityApproval_provider_df] DEFAULT 'dodo',
    [capability] NVARCHAR(80) NOT NULL,
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [PaymentCapabilityApproval_status_df] DEFAULT 'not_requested',
    [evidenceReference] NVARCHAR(1200),
    [approvedAt] DATETIME2,
    [updatedByIdentityId] NVARCHAR(191),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PaymentCapabilityApproval_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PaymentCapabilityApproval_provider_capability_key] UNIQUE NONCLUSTERED ([provider],[capability])
);

-- CreateTable
CREATE TABLE [dbo].[PaymentCustomer] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(191) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [PaymentCustomer_provider_df] DEFAULT 'dodo',
    [externalCustomerId] NVARCHAR(255) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PaymentCustomer_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PaymentCustomer_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PaymentCustomer_identityId_key] UNIQUE NONCLUSTERED ([identityId]),
    CONSTRAINT [PaymentCustomer_externalCustomerId_key] UNIQUE NONCLUSTERED ([externalCustomerId])
);

-- CreateTable
CREATE TABLE [dbo].[PaymentRecord] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(191) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [PaymentRecord_provider_df] DEFAULT 'dodo',
    [externalPaymentId] NVARCHAR(255) NOT NULL,
    [externalCheckoutSessionId] NVARCHAR(255),
    [purpose] NVARCHAR(60) NOT NULL,
    [purposeReferenceId] NVARCHAR(191),
    [planVersionId] NVARCHAR(1000),
    [externalSubscriptionId] NVARCHAR(255),
    [amountMinor] INT NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [taxMinor] INT,
    [settlementAmountMinor] INT,
    [settlementCurrency] NVARCHAR(8),
    [status] NVARCHAR(40) NOT NULL,
    [succeededAt] DATETIME2,
    [refundedAmountMinor] INT NOT NULL CONSTRAINT [PaymentRecord_refundedAmountMinor_df] DEFAULT 0,
    [disputed] BIT NOT NULL CONSTRAINT [PaymentRecord_disputed_df] DEFAULT 0,
    [providerUpdatedAt] DATETIME2,
    [metadataText] NVARCHAR(max),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [PaymentRecord_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [PaymentRecord_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [PaymentRecord_externalPaymentId_key] UNIQUE NONCLUSTERED ([externalPaymentId])
);

-- CreateTable
CREATE TABLE [dbo].[RefundRecord] (
    [id] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [RefundRecord_provider_df] DEFAULT 'dodo',
    [externalRefundId] NVARCHAR(255) NOT NULL,
    [paymentRecordId] NVARCHAR(1000),
    [externalPaymentId] NVARCHAR(255) NOT NULL,
    [amountMinor] INT NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [status] NVARCHAR(32) NOT NULL,
    [succeededAt] DATETIME2,
    [reason] NVARCHAR(2000),
    [providerUpdatedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RefundRecord_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [RefundRecord_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RefundRecord_externalRefundId_key] UNIQUE NONCLUSTERED ([externalRefundId])
);

-- CreateTable
CREATE TABLE [dbo].[VerificationRefundRequest] (
    [id] NVARCHAR(1000) NOT NULL,
    [ticketCandidateId] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [VerificationRefundRequest_provider_df] DEFAULT 'dodo',
    [externalPaymentId] NVARCHAR(255) NOT NULL,
    [providerLineItemId] NVARCHAR(255),
    [requestedAmountMinor] INT NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [status] NVARCHAR(40) NOT NULL CONSTRAINT [VerificationRefundRequest_status_df] DEFAULT 'pending',
    [providerRefundId] NVARCHAR(255),
    [providerStatus] NVARCHAR(40),
    [providerFailureCode] NVARCHAR(120),
    [providerFailureReason] NVARCHAR(1200),
    [reason] NVARCHAR(2000) NOT NULL,
    [localIdempotencyKey] NVARCHAR(191) NOT NULL,
    [requestedByIdentityId] NVARCHAR(191),
    [requestedAt] DATETIME2 NOT NULL CONSTRAINT [VerificationRefundRequest_requestedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [submittedAt] DATETIME2,
    [completedAt] DATETIME2,
    [providerUpdatedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerificationRefundRequest_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerificationRefundRequest_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerificationRefundRequest_localIdempotencyKey_key] UNIQUE NONCLUSTERED ([localIdempotencyKey])
);

-- CreateTable
CREATE TABLE [dbo].[DisputeRecord] (
    [id] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [DisputeRecord_provider_df] DEFAULT 'dodo',
    [externalDisputeId] NVARCHAR(255) NOT NULL,
    [paymentRecordId] NVARCHAR(1000),
    [externalPaymentId] NVARCHAR(255) NOT NULL,
    [amountText] NVARCHAR(80) NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [stage] NVARCHAR(40),
    [status] NVARCHAR(60) NOT NULL,
    [remarks] NVARCHAR(2000),
    [providerUpdatedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [DisputeRecord_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [DisputeRecord_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [DisputeRecord_externalDisputeId_key] UNIQUE NONCLUSTERED ([externalDisputeId])
);

-- CreateTable
CREATE TABLE [dbo].[SubscriptionRecord] (
    [id] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(191) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [SubscriptionRecord_provider_df] DEFAULT 'dodo',
    [externalSubscriptionId] NVARCHAR(255) NOT NULL,
    [planVersionId] NVARCHAR(1000) NOT NULL,
    [status] NVARCHAR(40) NOT NULL,
    [currentPeriodEnd] DATETIME2,
    [cancelAtPeriodEnd] BIT NOT NULL CONSTRAINT [SubscriptionRecord_cancelAtPeriodEnd_df] DEFAULT 0,
    [providerUpdatedAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [SubscriptionRecord_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [SubscriptionRecord_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [SubscriptionRecord_externalSubscriptionId_key] UNIQUE NONCLUSTERED ([externalSubscriptionId])
);

-- CreateTable
CREATE TABLE [dbo].[CouponDefinition] (
    [id] NVARCHAR(1000) NOT NULL,
    [code] NVARCHAR(80) NOT NULL,
    [audience] NVARCHAR(40) NOT NULL,
    [planId] NVARCHAR(191),
    [planVersionId] NVARCHAR(191),
    [effectType] NVARCHAR(40) NOT NULL,
    [effectValueText] NVARCHAR(200) NOT NULL,
    [validFrom] DATETIME2,
    [validUntil] DATETIME2,
    [maxRedemptions] INT,
    [perIdentityLimit] INT NOT NULL CONSTRAINT [CouponDefinition_perIdentityLimit_df] DEFAULT 1,
    [subscriptionCycles] INT,
    [preserveOnPlanChange] BIT NOT NULL CONSTRAINT [CouponDefinition_preserveOnPlanChange_df] DEFAULT 0,
    [redemptionCount] INT NOT NULL CONSTRAINT [CouponDefinition_redemptionCount_df] DEFAULT 0,
    [providerDiscountId] NVARCHAR(255),
    [providerSyncStatus] NVARCHAR(32) NOT NULL CONSTRAINT [CouponDefinition_providerSyncStatus_df] DEFAULT 'pending',
    [providerSyncError] NVARCHAR(1200),
    [enabled] BIT NOT NULL CONSTRAINT [CouponDefinition_enabled_df] DEFAULT 1,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CouponDefinition_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CouponDefinition_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CouponDefinition_code_key] UNIQUE NONCLUSTERED ([code])
);

-- CreateTable
CREATE TABLE [dbo].[CouponReservation] (
    [id] NVARCHAR(1000) NOT NULL,
    [couponId] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(191) NOT NULL,
    [slot] INT NOT NULL,
    [reservationKey] NVARCHAR(400) NOT NULL,
    [planVersionId] NVARCHAR(191) NOT NULL,
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [CouponReservation_status_df] DEFAULT 'reserved',
    [checkoutSessionId] NVARCHAR(255),
    [expiresAt] DATETIME2 NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [CouponReservation_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [CouponReservation_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CouponReservation_reservationKey_key] UNIQUE NONCLUSTERED ([reservationKey])
);

-- CreateTable
CREATE TABLE [dbo].[CouponRedemption] (
    [id] NVARCHAR(1000) NOT NULL,
    [couponId] NVARCHAR(1000) NOT NULL,
    [identityId] NVARCHAR(191) NOT NULL,
    [reservationId] NVARCHAR(1000),
    [paymentRecordId] NVARCHAR(1000),
    [externalPaymentId] NVARCHAR(255),
    [redeemedAt] DATETIME2 NOT NULL CONSTRAINT [CouponRedemption_redeemedAt_df] DEFAULT CURRENT_TIMESTAMP,
    [effectEndsAt] DATETIME2,
    CONSTRAINT [CouponRedemption_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [CouponRedemption_reservationId_key] UNIQUE NONCLUSTERED ([reservationId]),
    CONSTRAINT [CouponRedemption_externalPaymentId_key] UNIQUE NONCLUSTERED ([externalPaymentId])
);

-- CreateTable
CREATE TABLE [dbo].[WebhookReceipt] (
    [id] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(24) NOT NULL,
    [externalEventId] NVARCHAR(255) NOT NULL,
    [eventType] NVARCHAR(120) NOT NULL,
    [payloadHash] NVARCHAR(128) NOT NULL,
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [WebhookReceipt_status_df] DEFAULT 'pending',
    [processingStartedAt] DATETIME2,
    [processedAt] DATETIME2,
    [providerTimestamp] DATETIME2,
    [lastError] NVARCHAR(1200),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [WebhookReceipt_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [WebhookReceipt_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [WebhookReceipt_provider_externalEventId_key] UNIQUE NONCLUSTERED ([provider],[externalEventId])
);

-- CreateTable
CREATE TABLE [dbo].[Report] (
    [id] NVARCHAR(1000) NOT NULL,
    [reporterIdentityId] NVARCHAR(1000) NOT NULL,
    [subjectIdentityId] NVARCHAR(1000) NOT NULL,
    [category] NVARCHAR(80) NOT NULL,
    [details] NVARCHAR(2000) NOT NULL,
    [status] NVARCHAR(32) NOT NULL CONSTRAINT [Report_status_df] DEFAULT 'open',
    [resolution] NVARCHAR(1200),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Report_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [resolvedAt] DATETIME2,
    CONSTRAINT [Report_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateTable
CREATE TABLE [dbo].[VerifierPayout] (
    [id] NVARCHAR(1000) NOT NULL,
    [verifierId] NVARCHAR(1000) NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [amountMinor] INT NOT NULL,
    [status] NVARCHAR(32) NOT NULL CONSTRAINT [VerifierPayout_status_df] DEFAULT 'draft',
    [provider] NVARCHAR(24) NOT NULL CONSTRAINT [VerifierPayout_provider_df] DEFAULT 'dodo',
    [recipientReferenceSnapshot] NVARCHAR(255),
    [providerIdempotencyKey] NVARCHAR(191) NOT NULL,
    [providerPayoutId] NVARCHAR(255),
    [providerStatus] NVARCHAR(40) NOT NULL CONSTRAINT [VerifierPayout_providerStatus_df] DEFAULT 'not_submitted',
    [providerFailureCode] NVARCHAR(120),
    [providerFailureReason] NVARCHAR(1200),
    [providerMetadataText] NVARCHAR(max),
    [requestedByIdentityId] NVARCHAR(191),
    [requestedAt] DATETIME2,
    [settledAt] DATETIME2,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerifierPayout_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [VerifierPayout_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerifierPayout_providerIdempotencyKey_key] UNIQUE NONCLUSTERED ([providerIdempotencyKey])
);

-- CreateTable
CREATE TABLE [dbo].[VerifierPayoutLine] (
    [id] NVARCHAR(1000) NOT NULL,
    [payoutId] NVARCHAR(1000) NOT NULL,
    [ticketId] NVARCHAR(1000) NOT NULL,
    [ticketCandidateId] NVARCHAR(1000) NOT NULL,
    [verifierAmountMinor] INT NOT NULL,
    [adjustmentMinor] INT NOT NULL CONSTRAINT [VerifierPayoutLine_adjustmentMinor_df] DEFAULT 0,
    [adjustmentReason] NVARCHAR(1200),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerifierPayoutLine_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [VerifierPayoutLine_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerifierPayoutLine_ticketCandidateId_key] UNIQUE NONCLUSTERED ([ticketCandidateId])
);

-- CreateTable
CREATE TABLE [dbo].[VerifierBalanceAdjustment] (
    [id] NVARCHAR(1000) NOT NULL,
    [dedupeKey] NVARCHAR(400) NOT NULL,
    [verifierId] NVARCHAR(1000) NOT NULL,
    [currency] NVARCHAR(8) NOT NULL,
    [amountMinor] INT NOT NULL,
    [reason] NVARCHAR(1200) NOT NULL,
    [ticketId] NVARCHAR(191),
    [status] NVARCHAR(24) NOT NULL CONSTRAINT [VerifierBalanceAdjustment_status_df] DEFAULT 'open',
    [settledPayoutId] NVARCHAR(1000),
    [createdByIdentityId] NVARCHAR(191),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [VerifierBalanceAdjustment_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [settledAt] DATETIME2,
    CONSTRAINT [VerifierBalanceAdjustment_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [VerifierBalanceAdjustment_dedupeKey_key] UNIQUE NONCLUSTERED ([dedupeKey])
);

-- CreateTable
CREATE TABLE [dbo].[IntegrationCredential] (
    [id] NVARCHAR(1000) NOT NULL,
    [provider] NVARCHAR(40) NOT NULL,
    [encryptedSecretsText] NVARCHAR(max) NOT NULL,
    [settingsText] NVARCHAR(max) NOT NULL,
    [enabled] BIT NOT NULL CONSTRAINT [IntegrationCredential_enabled_df] DEFAULT 0,
    [status] NVARCHAR(32) NOT NULL CONSTRAINT [IntegrationCredential_status_df] DEFAULT 'unverified',
    [lastValidatedAt] DATETIME2,
    [lastValidationError] NVARCHAR(1200),
    [updatedByIdentityId] NVARCHAR(191),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [IntegrationCredential_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [IntegrationCredential_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [IntegrationCredential_provider_key] UNIQUE NONCLUSTERED ([provider])
);

-- CreateTable
CREATE TABLE [dbo].[AppSetting] (
    [key] NVARCHAR(160) NOT NULL,
    [valueText] NVARCHAR(max) NOT NULL,
    [valueType] NVARCHAR(32) NOT NULL,
    [updatedByIdentityId] NVARCHAR(191),
    [updatedAt] DATETIME2 NOT NULL,
    CONSTRAINT [AppSetting_pkey] PRIMARY KEY CLUSTERED ([key])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Session_identityId_expiresAt_idx] ON [dbo].[Session]([identityId], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLog_actorIdentityId_createdAt_idx] ON [dbo].[AuditLog]([actorIdentityId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AuditLog_entityType_entityId_createdAt_idx] ON [dbo].[AuditLog]([entityType], [entityId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CandidateFieldValue_fieldDefinitionId_candidateId_idx] ON [dbo].[CandidateFieldValue]([fieldDefinitionId], [candidateId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CandidateEmployment_candidateId_startDate_idx] ON [dbo].[CandidateEmployment]([candidateId], [startDate]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CandidateEducation_candidateId_idx] ON [dbo].[CandidateEducation]([candidateId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CandidateDocumentLink_candidateId_category_idx] ON [dbo].[CandidateDocumentLink]([candidateId], [category]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RecruiterContact_recruiterId_createdAt_idx] ON [dbo].[RecruiterContact]([recruiterId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RecruiterContact_candidateId_createdAt_idx] ON [dbo].[RecruiterContact]([candidateId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierOffering_active_currency_idx] ON [dbo].[VerifierOffering]([active], [currency]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationTicket_verifierId_status_idx] ON [dbo].[VerificationTicket]([verifierId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationTicket_requesterIdentityId_createdAt_idx] ON [dbo].[VerificationTicket]([requesterIdentityId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationTicketCandidate_ticketId_verificationStatus_idx] ON [dbo].[VerificationTicketCandidate]([ticketId], [verificationStatus]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationTicketCandidate_verifierPayableStatus_verifierPayableEarnedAt_idx] ON [dbo].[VerificationTicketCandidate]([verifierPayableStatus], [verifierPayableEarnedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationClaim_ticketId_candidateId_idx] ON [dbo].[VerificationClaim]([ticketId], [candidateId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationAttestation_candidateId_fieldKey_verifiedAt_idx] ON [dbo].[VerificationAttestation]([candidateId], [fieldKey], [verifiedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [JobSnapshot_portalId_status_idx] ON [dbo].[JobSnapshot]([portalId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [JobRequirement_jobSnapshotId_fieldKey_idx] ON [dbo].[JobRequirement]([jobSnapshotId], [fieldKey]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApplicationBlueprint_portalId_status_idx] ON [dbo].[ApplicationBlueprint]([portalId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [BlueprintField_blueprintId_pageIndex_idx] ON [dbo].[BlueprintField]([blueprintId], [pageIndex]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AnswerSet_jobSnapshotId_candidateId_idx] ON [dbo].[AnswerSet]([jobSnapshotId], [candidateId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApplicationLedger_candidateId_createdAt_idx] ON [dbo].[ApplicationLedger]([candidateId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApplicationLedger_jobSnapshotId_status_idx] ON [dbo].[ApplicationLedger]([jobSnapshotId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApplicationQueueItem_queueMode_status_notBefore_priority_idx] ON [dbo].[ApplicationQueueItem]([queueMode], [status], [notBefore], [priority]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [ApplicationQueueItem_candidateId_status_idx] ON [dbo].[ApplicationQueueItem]([candidateId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PlanDefinition_audience_state_sortOrder_idx] ON [dbo].[PlanDefinition]([audience], [state], [sortOrder]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PlanVersion_externalProductId_idx] ON [dbo].[PlanVersion]([externalProductId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [EntitlementGrant_identityId_startsAt_endsAt_idx] ON [dbo].[EntitlementGrant]([identityId], [startsAt], [endsAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PaymentRecord_identityId_createdAt_idx] ON [dbo].[PaymentRecord]([identityId], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PaymentRecord_externalSubscriptionId_status_idx] ON [dbo].[PaymentRecord]([externalSubscriptionId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PaymentRecord_purpose_purposeReferenceId_idx] ON [dbo].[PaymentRecord]([purpose], [purposeReferenceId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [PaymentRecord_externalCheckoutSessionId_idx] ON [dbo].[PaymentRecord]([externalCheckoutSessionId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefundRecord_paymentRecordId_status_idx] ON [dbo].[RefundRecord]([paymentRecordId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationRefundRequest_ticketCandidateId_status_idx] ON [dbo].[VerificationRefundRequest]([ticketCandidateId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationRefundRequest_status_requestedAt_idx] ON [dbo].[VerificationRefundRequest]([status], [requestedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerificationRefundRequest_externalPaymentId_status_idx] ON [dbo].[VerificationRefundRequest]([externalPaymentId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [DisputeRecord_paymentRecordId_status_idx] ON [dbo].[DisputeRecord]([paymentRecordId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [SubscriptionRecord_identityId_status_idx] ON [dbo].[SubscriptionRecord]([identityId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CouponReservation_couponId_identityId_status_expiresAt_idx] ON [dbo].[CouponReservation]([couponId], [identityId], [status], [expiresAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CouponReservation_checkoutSessionId_idx] ON [dbo].[CouponReservation]([checkoutSessionId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [CouponRedemption_couponId_identityId_idx] ON [dbo].[CouponRedemption]([couponId], [identityId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [WebhookReceipt_status_processingStartedAt_idx] ON [dbo].[WebhookReceipt]([status], [processingStartedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Report_subjectIdentityId_status_idx] ON [dbo].[Report]([subjectIdentityId], [status]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierPayout_verifierId_status_createdAt_idx] ON [dbo].[VerifierPayout]([verifierId], [status], [createdAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierPayout_provider_providerStatus_requestedAt_idx] ON [dbo].[VerifierPayout]([provider], [providerStatus], [requestedAt]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierPayoutLine_payoutId_idx] ON [dbo].[VerifierPayoutLine]([payoutId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierPayoutLine_ticketId_idx] ON [dbo].[VerifierPayoutLine]([ticketId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [VerifierBalanceAdjustment_verifierId_currency_status_idx] ON [dbo].[VerifierBalanceAdjustment]([verifierId], [currency], [status]);

-- AddForeignKey
ALTER TABLE [dbo].[OAuthCredential] ADD CONSTRAINT [OAuthCredential_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Session] ADD CONSTRAINT [Session_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[AdminMembership] ADD CONSTRAINT [AdminMembership_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[AdminMembership] ADD CONSTRAINT [AdminMembership_roleId_fkey] FOREIGN KEY ([roleId]) REFERENCES [dbo].[AdminRole]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateProfile] ADD CONSTRAINT [CandidateProfile_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateFieldValue] ADD CONSTRAINT [CandidateFieldValue_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateFieldValue] ADD CONSTRAINT [CandidateFieldValue_fieldDefinitionId_fkey] FOREIGN KEY ([fieldDefinitionId]) REFERENCES [dbo].[ProfileFieldDefinition]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateEmployment] ADD CONSTRAINT [CandidateEmployment_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateEducation] ADD CONSTRAINT [CandidateEducation_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidateDocumentLink] ADD CONSTRAINT [CandidateDocumentLink_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CandidatePreference] ADD CONSTRAINT [CandidatePreference_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[RecruiterProfile] ADD CONSTRAINT [RecruiterProfile_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[RecruiterContact] ADD CONSTRAINT [RecruiterContact_recruiterId_fkey] FOREIGN KEY ([recruiterId]) REFERENCES [dbo].[RecruiterProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RecruiterContact] ADD CONSTRAINT [RecruiterContact_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RecruiterCandidateBlacklist] ADD CONSTRAINT [RecruiterCandidateBlacklist_recruiterId_fkey] FOREIGN KEY ([recruiterId]) REFERENCES [dbo].[RecruiterProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[RecruiterCandidateBlacklist] ADD CONSTRAINT [RecruiterCandidateBlacklist_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierProfile] ADD CONSTRAINT [VerifierProfile_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierOffering] ADD CONSTRAINT [VerifierOffering_verifierId_fkey] FOREIGN KEY ([verifierId]) REFERENCES [dbo].[VerifierProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationTicket] ADD CONSTRAINT [VerificationTicket_verifierId_fkey] FOREIGN KEY ([verifierId]) REFERENCES [dbo].[VerifierProfile]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationTicketCandidate] ADD CONSTRAINT [VerificationTicketCandidate_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[VerificationTicket]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationTicketCandidate] ADD CONSTRAINT [VerificationTicketCandidate_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationClaim] ADD CONSTRAINT [VerificationClaim_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[VerificationTicket]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationAttestation] ADD CONSTRAINT [VerificationAttestation_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[VerificationTicket]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationAttestation] ADD CONSTRAINT [VerificationAttestation_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationAttestation] ADD CONSTRAINT [VerificationAttestation_verifierId_fkey] FOREIGN KEY ([verifierId]) REFERENCES [dbo].[VerifierProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationAttestation] ADD CONSTRAINT [VerificationAttestation_fieldDefinitionId_fkey] FOREIGN KEY ([fieldDefinitionId]) REFERENCES [dbo].[ProfileFieldDefinition]([id]) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[JobSnapshot] ADD CONSTRAINT [JobSnapshot_cycleId_fkey] FOREIGN KEY ([cycleId]) REFERENCES [dbo].[DiscoveryCycle]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[JobSnapshot] ADD CONSTRAINT [JobSnapshot_portalId_fkey] FOREIGN KEY ([portalId]) REFERENCES [dbo].[Portal]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[JobRequirement] ADD CONSTRAINT [JobRequirement_jobSnapshotId_fkey] FOREIGN KEY ([jobSnapshotId]) REFERENCES [dbo].[JobSnapshot]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationBlueprint] ADD CONSTRAINT [ApplicationBlueprint_portalId_fkey] FOREIGN KEY ([portalId]) REFERENCES [dbo].[Portal]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationBlueprint] ADD CONSTRAINT [ApplicationBlueprint_jobSnapshotId_fkey] FOREIGN KEY ([jobSnapshotId]) REFERENCES [dbo].[JobSnapshot]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[BlueprintField] ADD CONSTRAINT [BlueprintField_blueprintId_fkey] FOREIGN KEY ([blueprintId]) REFERENCES [dbo].[ApplicationBlueprint]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[BlueprintQuestion] ADD CONSTRAINT [BlueprintQuestion_blueprintId_fkey] FOREIGN KEY ([blueprintId]) REFERENCES [dbo].[ApplicationBlueprint]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[GeneratedAnswer] ADD CONSTRAINT [GeneratedAnswer_answerSetId_fkey] FOREIGN KEY ([answerSetId]) REFERENCES [dbo].[AnswerSet]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[GeneratedAnswer] ADD CONSTRAINT [GeneratedAnswer_questionId_fkey] FOREIGN KEY ([questionId]) REFERENCES [dbo].[BlueprintQuestion]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationLedger] ADD CONSTRAINT [ApplicationLedger_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationLedger] ADD CONSTRAINT [ApplicationLedger_jobSnapshotId_fkey] FOREIGN KEY ([jobSnapshotId]) REFERENCES [dbo].[JobSnapshot]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationQueueItem] ADD CONSTRAINT [ApplicationQueueItem_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationQueueItem] ADD CONSTRAINT [ApplicationQueueItem_jobSnapshotId_fkey] FOREIGN KEY ([jobSnapshotId]) REFERENCES [dbo].[JobSnapshot]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationQueueItem] ADD CONSTRAINT [ApplicationQueueItem_portalId_fkey] FOREIGN KEY ([portalId]) REFERENCES [dbo].[Portal]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationQueueItem] ADD CONSTRAINT [ApplicationQueueItem_blueprintId_fkey] FOREIGN KEY ([blueprintId]) REFERENCES [dbo].[ApplicationBlueprint]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[ApplicationQueueItem] ADD CONSTRAINT [ApplicationQueueItem_answerSetId_fkey] FOREIGN KEY ([answerSetId]) REFERENCES [dbo].[AnswerSet]([id]) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[PortalCredential] ADD CONSTRAINT [PortalCredential_candidateId_fkey] FOREIGN KEY ([candidateId]) REFERENCES [dbo].[CandidateProfile]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[PortalCredential] ADD CONSTRAINT [PortalCredential_portalId_fkey] FOREIGN KEY ([portalId]) REFERENCES [dbo].[Portal]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[PlanVersion] ADD CONSTRAINT [PlanVersion_planId_fkey] FOREIGN KEY ([planId]) REFERENCES [dbo].[PlanDefinition]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[EntitlementGrant] ADD CONSTRAINT [EntitlementGrant_identityId_fkey] FOREIGN KEY ([identityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[EntitlementGrant] ADD CONSTRAINT [EntitlementGrant_planVersionId_fkey] FOREIGN KEY ([planVersionId]) REFERENCES [dbo].[PlanVersion]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[PaymentRecord] ADD CONSTRAINT [PaymentRecord_planVersionId_fkey] FOREIGN KEY ([planVersionId]) REFERENCES [dbo].[PlanVersion]([id]) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[RefundRecord] ADD CONSTRAINT [RefundRecord_paymentRecordId_fkey] FOREIGN KEY ([paymentRecordId]) REFERENCES [dbo].[PaymentRecord]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerificationRefundRequest] ADD CONSTRAINT [VerificationRefundRequest_ticketCandidateId_fkey] FOREIGN KEY ([ticketCandidateId]) REFERENCES [dbo].[VerificationTicketCandidate]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[DisputeRecord] ADD CONSTRAINT [DisputeRecord_paymentRecordId_fkey] FOREIGN KEY ([paymentRecordId]) REFERENCES [dbo].[PaymentRecord]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[SubscriptionRecord] ADD CONSTRAINT [SubscriptionRecord_planVersionId_fkey] FOREIGN KEY ([planVersionId]) REFERENCES [dbo].[PlanVersion]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CouponReservation] ADD CONSTRAINT [CouponReservation_couponId_fkey] FOREIGN KEY ([couponId]) REFERENCES [dbo].[CouponDefinition]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_couponId_fkey] FOREIGN KEY ([couponId]) REFERENCES [dbo].[CouponDefinition]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_reservationId_fkey] FOREIGN KEY ([reservationId]) REFERENCES [dbo].[CouponReservation]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[CouponRedemption] ADD CONSTRAINT [CouponRedemption_paymentRecordId_fkey] FOREIGN KEY ([paymentRecordId]) REFERENCES [dbo].[PaymentRecord]([id]) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[Report] ADD CONSTRAINT [Report_reporterIdentityId_fkey] FOREIGN KEY ([reporterIdentityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[Report] ADD CONSTRAINT [Report_subjectIdentityId_fkey] FOREIGN KEY ([subjectIdentityId]) REFERENCES [dbo].[Identity]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierPayout] ADD CONSTRAINT [VerifierPayout_verifierId_fkey] FOREIGN KEY ([verifierId]) REFERENCES [dbo].[VerifierProfile]([id]) ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierPayoutLine] ADD CONSTRAINT [VerifierPayoutLine_payoutId_fkey] FOREIGN KEY ([payoutId]) REFERENCES [dbo].[VerifierPayout]([id]) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierPayoutLine] ADD CONSTRAINT [VerifierPayoutLine_ticketId_fkey] FOREIGN KEY ([ticketId]) REFERENCES [dbo].[VerificationTicket]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierPayoutLine] ADD CONSTRAINT [VerifierPayoutLine_ticketCandidateId_fkey] FOREIGN KEY ([ticketCandidateId]) REFERENCES [dbo].[VerificationTicketCandidate]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierBalanceAdjustment] ADD CONSTRAINT [VerifierBalanceAdjustment_verifierId_fkey] FOREIGN KEY ([verifierId]) REFERENCES [dbo].[VerifierProfile]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[VerifierBalanceAdjustment] ADD CONSTRAINT [VerifierBalanceAdjustment_settledPayoutId_fkey] FOREIGN KEY ([settledPayoutId]) REFERENCES [dbo].[VerifierPayout]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

CREATE UNIQUE NONCLUSTERED INDEX [Identity_normalizedMobile_key] ON [dbo].[Identity]([normalizedMobile]) WHERE [normalizedMobile] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [VerificationRefundRequest_providerRefundId_key] ON [dbo].[VerificationRefundRequest]([providerRefundId]) WHERE [providerRefundId] IS NOT NULL;
CREATE UNIQUE NONCLUSTERED INDEX [VerifierPayout_providerPayoutId_key] ON [dbo].[VerifierPayout]([providerPayoutId]) WHERE [providerPayoutId] IS NOT NULL;
