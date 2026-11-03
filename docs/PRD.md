> HISTORICAL: this former broad hiring-platform specification is superseded as public-launch authority by docs/ADR-2026-11-03-OUTREACH-FIRST-LAUNCH.md, docs/PRODUCT-STRATEGY.md and docs/ROADMAP.md. Preserve the material below as history; do not implement or expose deferred modules solely because they appear here.

---

# Hiring Platform — Product Requirements & Delivery Specification (PRD)

> Historical product requirements snapshot. Current implementation authority is the active completion plan and current provider/deployment documents.

**Document purpose:** Agent-ready product, architecture, UX, testing, and deployment contract for building the platform end to end.

**Product name:** Configured at deployment/runtime via `APP_NAME`; the repository does not hard-code a commercial brand.  
**Primary tagline:** configured through `APP_TAGLINE` / the owner-controlled branding configuration; it must not be embedded in application source or infrastructure.  
**Secondary positioning:** A hiring platform where candidates do not search and apply manually, and recruiters discover structured, eligible candidates directly without resume screening.

**Status:** Build specification  
**Prepared:** 10 September 2026  
**Primary deployment target:** Microsoft Azure, optimized for ongoing free allowances and scale-to-zero services  
**Repository/CI:** provider-neutral; source hosting is not an application dependency.

---

## 0. Agent execution directive

Astra should treat this document as the source of truth for product behavior and delivery. Build the product end to end, including the web application, APIs, data model, authentication, Gmail integration, recruiter workflows, background-verification workflows, AI-assisted application automation, payments, admin controls, local development environment, automated tests, infrastructure-as-code, CI/CD, and CLI deployment.

The implementation should favor simple, maintained libraries and clear provider abstractions over bespoke infrastructure. The codebase should be understandable and operable by one developer or a very small team. Each external integration must be isolated behind a narrow adapter so it can be replaced later without rewriting product logic.

Where this document specifies a user outcome but not a screen-level interaction, Astra should choose the conventional, lowest-friction UX used by modern SaaS products. Product behavior, authorization, pricing, entitlements, data access, and verification state must always be enforced server-side even if the UI also prevents invalid actions.

The completed repository must include everything needed to run locally and deploy from a terminal. After required third-party credentials are supplied, infrastructure and application deployment must be executable from the CLI without manual Azure portal work. Azure CLI may be assumed to be authenticated. CI/source-hosting provider authentication is optional and must not be part of application configuration. External providers such as Google and Dodo Payments still require their own issued credentials and approvals; deployment must fail fast with a useful message when those are absent.

---

## 1. Product vision

the platform reverses the usual hiring funnel. Candidates build one structured, authoritative profile and connect their Gmail account. the platform synchronizes compatible roles from a normalized external job-feed provider and can submit applications on behalf of eligible candidates. Recruiters do not post jobs into the platform and do not screen uploaded resumes. Instead, recruiters search and filter the structured candidate dataset directly and contact suitable candidates through an email interface backed by their connected Gmail account.

A third participant group, background-verification providers, can verify specific candidate claims. Verification is represented as a time-bound, versioned trust signal tied to the exact profile values that were checked. Recruiters can therefore filter for current verified claims and avoid repeating verification unnecessarily.

The platform should solve four high-friction problems:

1. Candidates repeatedly re-entering the same information across fragmented job portals.
2. Qualified candidates being lost in application volume, keyword-heavy ATS screening, and resume review bottlenecks.
3. Recruiters spending time screening clearly ineligible applications instead of directly discovering matching candidates.
4. Background-verification work being fragmented across email, documents, payment, status tracking, and repeated checks.

the platform is not a job board. There is no public the platform job listing experience and no the platform “Apply” button for candidates.

---

## 2. Final decisions resolved from the source notes

The following decisions supersede earlier alternatives mentioned in the source notes:

- The product display name is configuration (`APP_NAME`/`NEXT_PUBLIC_APP_NAME`) and must not be embedded in source/resource identifiers.
- Candidate plans are **owner-created, versioned commercial configurations**, not hard-coded plan identities. A typical launch can expose Free and Premium archetypes, but the owner may add, disable, mark coming-soon, or replace plans without a deployment.
- Queue and AI behavior comes from plan entitlements. A Free-style plan normally uses a **shared/public application queue** and generic subjective answers; a Premium-style plan normally uses a **logical personal queue** and can receive a higher-quality AI model tier with profile-specific subjective answers. Other plans may combine supported entitlements as configured by the owner.
- AI access is provided by the platform. End users do **not** provide their own model API keys.
- The only AI gateway in v1 is the user-specified **AgentOrbit serverless circular failover proxy**. Its base URL and client key are environment secrets. No LiteLLM layer is required.
- CAPTCHA solving is **not part of v1**. If a CAPTCHA is encountered, the application is marked blocked by CAPTCHA and skipped. CAPTCHA-compatible handling may be evaluated later as a feature-flagged roadmap item.
- Competitive-programming profile rank fetching is **not in v1**.
- Recruiters do not receive a raw bulk export of candidate email addresses in v1. They select candidates and send individualized emails from an in-product Gmail-backed composer.
- Candidates cannot message other candidates.
- Candidates cannot initiate new conversations with recruiters or background verifiers. Recruiters and verifiers can initiate; candidates can reply to resulting email threads.
- Candidate-side recruiter blacklisting is removed from the the platform data model. Candidates can use Gmail blocking and the platform’s reporting flow.
- Recruiter-specific candidate blacklisting remains so a recruiter can hide profiles from their own future searches.
- Admin-created fake production profiles are not required. Demo mode uses separate non-production demo data and an authentication bypass adapter.
- Structured profile data is authoritative for discovery and matching. A resume may exist as a private application artifact, but recruiters do not screen or receive it through the platform.
- Candidate demographic/self-identification fields may be collected when needed for downstream application forms, but protected/sensitive characteristics must not be used for recruiter discovery, ranking, or eligibility decisions. Recruiter filters are limited to legitimate job-related criteria and verification state.

---

## 3. Product principles

### 3.1 Structured data over resumes

Every reusable fact about a candidate should be stored as structured profile data. This data powers filtering, matching, verification, job-application mapping, and profile completeness. The resume is not a source of truth for recruiters and is not passed to recruiters as part of search or screening.

### 3.2 Deterministic before AI

Use deterministic parsing, mappings, selectors, validation, normalization, and workflow execution whenever practical. Use AI only where ambiguity genuinely requires semantic reasoning, subjective answer generation, or exploration of a previously unknown application flow.

### 3.3 AI plans; deterministic workers execute

For each external job application, the platform should learn and persist the application flow once, map deterministic application fields to the platform’s profile schema, identify conditional fields, and record subjective questions. Later candidate submissions should reuse that blueprint rather than repeatedly asking an AI model to rediscover the same form.

### 3.4 Least repeated work

Job discovery happens once per configured cycle. Matching and queue creation happen once per cycle snapshot. Form discovery happens once per job/application-flow version when possible. Generic subjective answers happen once per job question. Premium personalized subjective answers happen once per selected candidate/question combination.

### 3.5 Cost-aware serverless execution

The production design should scale to zero and separate independent work units. Short request/response and orchestration tasks belong in short-lived APIs/functions. Browser automation belongs in isolated, bounded worker executions. No worker should remain alive waiting for unrelated work.

### 3.6 Explicit trust boundaries

AI tools, background verifiers, recruiters, and admins receive only the minimum data their current operation authorizes. Authorization is checked at the backend at every data boundary.

### 3.7 Configuration over code changes

The owner/admin dashboard controls commercial plans, feature availability, candidate schema fields, queue limits, worker concurrency, job-feed settings, verifier settings, coupons, deadlines, model tiers, verification freshness, and other operational behavior without requiring code edits.

### 3.8 Small-team maintainability

Prefer a small number of services, shared domain packages, clear interfaces, idempotent jobs, and straightforward relational records. Avoid architectures that require a dedicated platform team.

---

## 4. Personas and access model

Every authenticated person has one global identity and exactly one marketplace persona:

- **Candidate**
- **Recruiter**
- **Background Verifier**

Administrative access is a separate RBAC overlay and may be assigned to a trusted account without creating a second marketplace identity.

### 4.1 Global identity uniqueness

A Google account is globally unique across the platform. The same Google identity/email cannot be used to create another candidate, recruiter, or verifier account. A normalized mobile number must also be unique across active accounts when provided as a uniqueness-controlled field.

Use Google’s immutable OpenID Connect `sub` claim as the durable external identity key. Store the current Gmail address as contact/login metadata and enforce a unique normalized email constraint as an additional product rule.

### 4.2 Persona selection

On first sign-in, the user chooses Candidate, Recruiter, or Background Verifier. The chosen persona is persistent. If a persona conversion is ever needed, it should be an explicit admin-assisted migration rather than creating overlapping accounts.

### 4.3 Owner and admins

The initial owner has all permissions. The owner can create custom admin roles and grant granular permissions such as:

- user moderation
- candidate field/schema management
- recruiter controls
- background-verifier approval and configuration
- verification policy/SLA controls
- plan and pricing management
- coupons/promotions
- payment/refund administration
- job-feed provider and synchronization configuration
- queue/worker controls
- AI/model settings
- feature flags
- analytics
- admin-role management

Every privileged change must be auditable.

---

## 5. Authentication and Gmail integration

### 5.1 Authentication model

Google/Gmail connection is the only end-user authentication method in v1. Sign-in establishes identity and requests the Gmail permissions required for the product’s email-backed features.

Use Google Identity Services/OpenID Connect for identity and the Gmail API for mailbox capabilities. the platform must use the narrowest Gmail scopes that still support the required features: reading required mail, displaying/replying to email threads, sending messages, and optionally updating message state. The all-mail `mail.google.com` scope should only be required if a feature truly needs capabilities that narrower Gmail API scopes cannot provide.

Because Gmail read/modify access is classified by Google as restricted scope access, public launch depends on Google OAuth verification and potentially an annual security assessment. Treat OAuth approval as a launch dependency rather than an implementation detail.

### 5.2 Gmail-backed in-product email client

The product includes an email interface so users can handle relevant communication without leaving the platform. Gmail remains the source of truth; the platform does not create a parallel message store.

Required capabilities:

- inbox/thread list
- thread view
- search
- compose
- reply/reply-all where appropriate
- sent state based on Gmail
- link/open in Gmail for users who prefer their normal client
- context labels in the platform indicating whether a thread relates to recruiter outreach, background verification, or an automated job application when the platform can identify the relationship

The product may persist Gmail message/thread IDs and lightweight linkage metadata, but not a second canonical copy of message bodies.

### 5.3 AI mailbox broker

The application agent must never receive unrestricted database access to Gmail tokens or arbitrary user mail. It calls a server-side mailbox tool with a strict schema. The broker verifies the candidate/application context and returns only the requested permitted messages, such as the latest message or latest N messages matching a portal sender/domain and recent time window.

One-time passwords and password-reset links are retrieved just in time. OTP values are ephemeral and should not be retained as durable account data.

### 5.4 Mobile number

Google OpenID Connect does not reliably provide the user’s phone number, so mobile number is a separate profile field. It can be made mandatory by the admin schema. v1 may enforce normalized global uniqueness without paid SMS verification. Phone OTP verification can be added later behind a provider abstraction if commercially viable.

---

## 6. Candidate profile system

### 6.1 Admin-defined schema

Candidate fields are metadata-driven. Admins can add and reorder profile fields without a deployment.

Every field has one of three states:

- **Enabled** — visible/editable but optional
- **Mandatory** — visible/editable and required before profile completion/application eligibility
- **Disabled** — not collected or shown in normal profile editing; existing stored values are preserved unless explicitly removed under retention rules

Supported field types should include at minimum:

- short text
- long text
- integer/decimal
- money
- date
- date range
- boolean
- single-select enum
- multi-select enum/tags
- email
- phone
- URL
- PDF link
- country/region/location

Field definitions should support configurable label, help text, section, sort order, min/max length, numeric range, pattern/format rules, allowed values, whether multi-entry is allowed, whether the field contributes to keyword search, whether it is recruiter-visible, whether it is recruiter-filterable, whether it can be application-mapped, and whether changing it invalidates related verification attestations.

Sensitive/protected fields require a classification flag so they can be collected for candidate-controlled downstream application use without becoming recruiter search/ranking criteria.

### 6.2 Core candidate information

The initial schema should cover the commonly reused information required by major application portals, including:

- legal/preferred name
- Gmail address
- mobile number
- date of birth where legitimately required for applications/verification
- current city/region/country
- current and permanent address where enabled
- languages
- nationality/citizenship where enabled
- work-authorization countries and visa/work-right details
- willingness to relocate
- preferred job locations
- remote/hybrid/on-site preferences
- employment-type preferences (full-time, part-time, contract, internship where applicable)
- minimum acceptable salary normalized to USD plus optional original currency/value
- total years of experience, automatically calculated
- employment history
- education history
- projects
- skills and technology stack
- certifications/credentials
- portfolio/LinkedIn/GitHub or other professional links
- candidate summary
- optional self-identification/application survey data required by downstream portals, isolated from recruiter discovery
- private resume PDF link used by the application agent where a portal requests a resume
- verification-evidence PDF links associated with specific claims

### 6.3 Employment history

Each employment entry should support organization, role/title, employment type, location, start/end dates, current-role flag, responsibilities/accomplishments, skills/technologies, relevant links, and evidence links.

Total years of experience is computed from the union of employment date intervals so overlapping concurrent roles are not blindly double-counted. Future dates and inverted date ranges must be rejected.

### 6.4 Education

Education entries support institution, program/degree, specialization, location, start/end dates, graduation date, grades/percentage/GPA as applicable, and evidence links. The schema should allow school-level and higher-education records without hard-coding a single country’s education system.

### 6.5 Evidence and PDF-link fields

The platform does not host the user’s evidence files as durable application storage in v1. Evidence fields store HTTPS URLs to externally hosted PDF documents. A PDF-link field is not considered valid merely because the URL exists or ends in `.pdf`. The platform must fetch, inspect, and render the exact document before accepting the field.

For every new or changed PDF-link field, the validation flow is mandatory:

1. Validate the HTTPS URL and normalize it without changing the user-visible source value.
2. Fetch the resource server-side with bounded connect/read timeouts, a bounded maximum byte size, and a bounded redirect count. Every redirect target must be revalidated.
3. Apply SSRF protections to the original host and every redirect/DNS resolution. Reject loopback, link-local, private/internal networks, cloud metadata endpoints, unsafe ports, DNS rebinding, and non-HTTP(S) schemes.
4. Confirm the resource is downloadable without relying on the filename extension or a successful `HEAD` response.
5. Verify PDF identity using both response metadata where available and the actual PDF file signature/structure. HTML error pages, images renamed to `.pdf`, truncated files, and malformed PDFs must fail validation.
6. Parse the document with a maintained PDF library and verify that it is readable, has at least one renderable page, and does not require a password. Encrypted/password-protected PDFs are rejected in v1 so background-verification and application workers never depend on undisclosed passwords or unsupported encryption behavior.
7. Render the validated PDF back to the candidate in the profile UI before the value can be confirmed. The preview must render the downloaded bytes through the application (for example with a maintained PDF renderer such as PDF.js), not merely embed or hyperlink the remote URL. The user must be able to inspect every page, or navigate through all pages, and explicitly confirm that the preview is the intended readable document.
8. Do not durably store the PDF bytes as the source document. Temporary bytes/cache used for validation and preview must be bounded and discarded according to the implementation’s short-lived cache policy. Persist only the source URL and validation metadata needed for integrity and audit, including at minimum byte size, page count, content hash (SHA-256 or equivalent), validation timestamp, and validation state.
9. When a previously accepted PDF URL is revalidated and its content hash changes, becomes inaccessible, becomes encrypted, or stops being a valid/renderable PDF, mark that evidence field stale/invalid and require candidate review/reconfirmation before it can be treated as verified evidence.
10. Revalidate evidence before creating a background-verification request and again when an assigned verifier first opens the evidence. A verifier must never be shown an old “validated” badge for a URL that is no longer retrievable or whose content has changed.

The candidate flow must therefore be: **paste PDF URL → validate/download safely → parse → render preview → candidate confirms → save field**. Validation or rendering failure must show an actionable error and must not save the field as valid.

The UI should explain that external document hosting is controlled by the user. The link must be retrievable by the platform without the user’s browser cookies or local filesystem. If the external host later revokes or expires access, the evidence becomes stale until the candidate supplies and confirms a working replacement link. A remotely hosted document should never be described as private merely because the platform does not durably store its bytes.

### 6.6 Profile truthfulness and edit limits

Text fields need sane admin-configurable maximum lengths. Default long-form limits should prevent extremely large profile payloads while still permitting detailed experience; a typical ceiling is around 500 words for long narrative fields unless a field explicitly needs more.

The profile UI should explain that structured data is used directly for matching and applications, and users are expected to provide accurate information they can support.

### 6.7 Verification-aware editing

Before a candidate changes a value that currently has a valid verification attestation, show a confirmation explaining that the specific verification tied to the old value will become stale after the edit.

Do not erase historical verification records. Store the attested snapshot and mark affected attestations stale/superseded. Recompute any aggregate “verified” badge based on the current profile version and configured freshness policy.

---

## 7. Candidate user flow

### 7.1 First-time onboarding

1. User selects “Continue with Google”.
2. Google authentication/consent completes.
3. the platform checks the Google identity and email against global uniqueness rules.
4. User chooses Candidate.
5. Candidate accepts platform terms and grants required Gmail permissions.
6. Candidate completes mandatory profile sections defined by the current admin schema.
7. Candidate provides and validates a unique mobile number field if mandatory.
8. Candidate adds private resume/evidence links where enabled.
9. the platform validates mandatory fields and PDF links.
10. Candidate sees a profile-completeness summary and a clear indication of whether automated application eligibility is active.
11. Candidate starts on the Free plan unless a valid paid entitlement/coupon says otherwise.

### 7.2 Returning candidate dashboard

The candidate dashboard should surface:

- profile completeness and missing mandatory items
- current plan and entitlement
- current verification status/freshness
- aggregate application statistics
- recent application failures requiring candidate action
- Gmail-backed messages/replies
- background-verification tickets
- billing/customer-portal entry when applicable

A detailed application-history page may be simple in v1, but the backend must retain a lightweight application ledger for duplicate prevention, troubleshooting, and statistics.

### 7.3 Account deletion

Candidates can request account deletion while authenticated through the existing Google identity. Deletion must revoke/clear active sessions, stop future queue creation, remove active queue items, revoke verifier access, disconnect stored OAuth tokens, and apply the platform’s documented retention/anonymization policy to records that must be retained for financial/audit reasons.

The globally unique mobile number becomes reusable only after deletion reaches the state where reuse is safe under retention rules.

---

## 8. Recruiter experience

### 8.1 Recruiter onboarding

1. User signs in with Google and chooses Recruiter.
2. User completes recruiter/company profile information required by admin.
3. the platform applies recruiter plan/entitlement state.
4. Recruiter enters the candidate discovery workspace.

### 8.2 Candidate discovery

Recruiter search supports:

- structured filters for recruiter-visible and recruiter-filterable job-related fields
- verified/unverified/stale-verification filters
- location and location-preference filters
- total years of experience ranges
- skills/technology filters
- education filters where job-related
- work-authorization filters
- employment-type and work-mode preference filters
- minimum salary compatibility where role compensation is known
- keyword search across recruiter-visible searchable profile text
- candidate plan type only if the owner chooses to expose this operationally; it must never influence job eligibility by default

The UI always shows the current matching candidate count, including the total candidate count when no filters are active.

Protected demographic/self-identification characteristics are not recruiter search or ranking inputs.

### 8.3 Keyword normalization

Keyword search should tolerate formatting mismatch through deterministic normalization: Unicode/case normalization, whitespace collapse, punctuation normalization, dash/period/quote handling, common tokenization, and configured aliases/synonyms. Search should support reasonable fuzzy matching without turning recruiter filtering into opaque AI scoring.

### 8.4 Ranking

Within a valid filtered result set, ranking is deterministic and explainable. Ranking inputs may include:

- exact/fuzzy keyword relevance
- number/strength of matched requested skills
- verification freshness/relevance
- contact-fatigue fairness: candidates contacted more recently are slightly de-prioritized relative to otherwise similar candidates

A recruiter’s own blacklist hides that candidate from the recruiter’s future result sets. Cross-recruiter blacklist counts must not become a hidden global reputation score.

### 8.5 Selecting candidates

Recruiters can:

- select candidates manually;
- enter N and select the top N current results;
- remove candidates before contact;
- review the exact recipient count and commercial cost/entitlement impact before sending.

### 8.6 Outreach composer

The recruiter can compose one message for a selected set of candidates. For privacy and thread quality, the platform sends a separate Gmail message to each selected candidate rather than exposing a shared recipient list.

The composer should support subject, body, basic formatting, optional saved templates later, and a clear count of recipients. Sending must respect Gmail/API limits and the platform’s plan entitlement. Rate-limit failures are queued for later delivery rather than hammered with immediate retries.

Each resulting Gmail thread is linked to the candidate/recruiter relationship in the platform. Candidates may reply; recruiters may continue the thread in the platform or Gmail.

### 8.7 Recruiter commercial access

The owner can configure recruiter monetization as:

- one-time payment for a specific outreach/contact batch or entitlement;
- periodic subscription with configurable cadence and entitlements;
- coupons/free trial/discounted access.

Exact prices and periods are configuration, not code constants.

---

## 9. Background-verifier marketplace/workspace

### 9.1 Verifier onboarding

A background-verifier account includes:

- provider/agency name and profile
- supported countries/regions/states
- offered verification categories
- base price per configured verification package/check
- target turnaround/SLA
- status: pending approval, active, suspended
- optional credentials/assurance metadata requested by the platform owner

Only active approved verifiers appear in requester discovery.

### 9.2 Verification categories

The system should support modular verification categories rather than one monolithic boolean. Initial categories can include:

- identity/document consistency
- address
- education
- employment
- professional certification/license
- work authorization/right to work

Additional categories can be added later through the same domain model where legally and operationally appropriate.

### 9.3 Verification request initiation

A request can be initiated by:

- a candidate for their own profile;
- a recruiter for one or more selected candidates.

Requester flow:

1. Open Background Verification.
2. Choose candidate(s): self, selected recruiter search results, or entered registered email addresses where the requester has the required entitlement.
3. If email addresses are entered, show a confirmation/resolution step before payment so the requester does not pay against typos or non-matching users.
4. Choose verification scope/package.
5. Filter verifiers by supported region and service.
6. Choose a verifier and see base price, platform fee/commission, taxes if applicable, total, and SLA/deadline.
7. Confirm request and payment/entitlement.
8. Candidate consent is obtained before verifier profile/evidence access is granted.
9. A verification ticket is created for each candidate-verifier assignment.

### 9.4 Consent and scoped access

A ticket is the authorization boundary. A verifier can access only the candidate profile fields and evidence links needed for that ticket’s requested checks. The verifier cannot browse unrelated candidates.

Candidate consent must identify the requester, verifier, requested checks, data categories shared, and ticket deadline. Consent state is auditable.

### 9.5 Ticket lifecycle

Recommended lifecycle:

- Draft
- Awaiting Payment
- Awaiting Candidate Consent
- Assigned
- In Review
- Needs Information
- Completed — Verified
- Completed — Discrepancy
- Completed — Unable to Verify
- Rejected/Invalid Request where appropriate
- Cancelled
- Refund Pending
- Refunded
- Closed

The ticket contains the requester, candidate, verifier, requested checks, price snapshot, commission snapshot, payment reference, deadline, consent, candidate-profile snapshot/version, status history, and verifier-access grant.

### 9.6 Verifier workbench

For each check item, the verifier can record:

- claim/value being checked
- evidence supplied
- verification method/source category
- status: verified, discrepancy, unable to verify, more information required
- explanatory notes
- verification timestamp
- optional expiry/freshness date according to platform policy

Education verification commonly confirms institution, course/degree, attendance/graduation dates, and credential data using institution records or recognized verification sources. Employment verification commonly confirms employer, title, and dates by contacting the employer/agent or using supporting documents if direct verification is unavailable. The UI should be optimized around these claim-by-claim workflows rather than a single free-text report box.

### 9.7 Requests for more information and rejection

When more information is needed, the verifier initiates an email thread to the candidate from the Gmail-backed interface and the ticket enters Needs Information.

A verifier cannot complete a negative/rejected outcome without a mandatory reason. If an explanatory candidate email is required by the selected workflow, the send action and final status transition happen together so the ticket cannot be closed without feedback.

### 9.8 Ticket closure and immutability

Once a ticket is closed, the verifier’s write access ends immediately and profile/evidence access is revoked. Completed verification results are immutable historical records. Corrections or disputes create a new controlled review/reopen record rather than silently editing a completed report.

### 9.9 Verification badges and freshness

Candidate profile trust indicators derive from current non-stale attestations. Recruiters can filter by current verification state and, where useful, minimum verification date/freshness.

If the candidate changes a verified value, only attestations dependent on that value become stale. The historical report remains available to authorized parties as a record of what was verified at that time.

### 9.10 Deadline and refunds

The platform owner configures default verifier deadlines and whether requesters may choose from approved deadline/SLA options. If a verifier misses the applicable deadline, the request can automatically become refund-eligible according to provider rules.

The payment layer must query/configure the payment provider’s actual refundable window. Dodo Payments currently documents a 30-day refund initiation window; v1 deadlines for Dodo-backed refundable transactions should therefore fit within the provider’s enforceable refund period rather than promising an impossible later automatic refund.

---

## 10. Reporting and moderation

Candidates, recruiters, and verifiers can be reported from relevant profile/thread/ticket contexts. Reports include category, explanation, linked evidence/reference, reporter, target account, timestamp, and status.

Admins with moderation permission can:

- review reports;
- warn users;
- temporarily suspend capabilities;
- suspend account access;
- ban accounts;
- record internal notes;
- reverse actions where permitted.

Moderation actions and changes are audited. Banned/suspended identities must not be able to create another persona with the same Google identity/email or globally unique mobile number.

---

## 11. External job feed

### 11.1 Provider model

The platform receives active jobs through a versioned `JobFeedProvider` boundary. The provider returns normalized job records containing a stable upstream identifier, title, company, location, description or description reference, source/provider metadata, canonical job URL, application URL, published/updated timestamps, structured fields exposed by the upstream service, and active/closed state where available.

The v1 default provider is the public **FreeHire** API. Its base URL is configuration-driven so the same adapter can target the hosted API or a compatible self-hosted deployment without changing domain logic. Provider-specific response models remain inside the integration package; the rest of the platform consumes the internal normalized job contract.

The job-feed integration records provider health, last successful synchronization, latency/error state, and the upstream identifiers needed for revalidation. Local application, matching, queue, and ledger records reference the normalized internal job ID rather than depending directly on a provider-specific ID.

### 11.2 Demand-driven synchronization cycle

Each configurable discovery cycle derives a bounded set of market queries from the current active candidate population and owner-defined discovery limits. Query dimensions may include role/category, normalized skills, country/region, work mode, employment type, seniority/derived experience, authorization/visa constraints, and other job-relevant fields represented by the upstream provider. Equivalent query partitions are deduplicated before network calls.

For FreeHire, use its public search/agent-search endpoints with the largest supported page size and split broad searches into narrower deterministic partitions when required by the provider's pagination window. Cache normalized results so identical market queries within a freshness window reuse the existing synchronization result.

A cycle:

1. builds and deduplicates market-query partitions from candidate demand;
2. fetches active jobs from the configured provider;
3. normalizes and deduplicates jobs by stable provider identity, canonical application URL, and fallback fingerprint;
4. stores a lightweight local job record and the description/structured requirements needed for matching;
5. updates first-seen, last-seen, upstream-updated, and provider-health metadata;
6. marks locally cached jobs stale/closed according to upstream evidence and configured freshness rules;
7. creates the application-cycle snapshot after synchronization for that cycle completes.

Application queues are generated from a stable cycle snapshot.

### 11.3 FreeHire application metadata

When FreeHire exposes a captured application-form record for a selected job, use that data as an input to application-blueprint learning. Captured basics, questions, provider identity, copies/locations, and structured job enrichment can reduce browser exploration while the browser remains the authority for the live application flow.

### 11.4 Feed continuity

The platform keeps a rolling normalized job cache and the last successful discovery snapshot. A configurable freshness window allows already-discovered active jobs to continue through matching/application while an upstream provider is temporarily unhealthy.

The job-feed provider base URL and provider implementation are replaceable configuration boundaries. The FreeHire adapter is compatible with the hosted service and a self-hosted FreeHire deployment. Additional job-feed providers can implement the same internal contract without changing matching, queues, application blueprints, or candidate/recruiter features.

---

## 12. Job-description to filter translation

### 12.1 Deterministic-first requirement extraction

the platform converts a job description into structured candidate filters. Deterministic extraction is attempted before AI.

Normalization covers casing, Unicode, punctuation, dashes, periods, spacing, common abbreviations, and equivalent range syntax. Examples such as “0–2 years”, “0 to 2 years”, and “0-2 yrs” should normalize to the same experience constraint.

The extractor should map normalized tokens/phrases against the finite vocabulary created by candidate field options, skills, countries, work modes, employment types, authorization types, and other job-relevant filters. A maintained fuzzy-matching library can be used for option mapping.

### 12.2 Intent patterns

Certain requirements need deterministic intent parsing rather than literal token matching, including:

- experience ranges/minimums/maximums
- remote/hybrid/on-site
- relocation requirements
- employment type
- location/country
- work authorization/visa requirement
- education degree level where required
- salary range where present

### 12.3 AI fallback

If deterministic extraction cannot confidently resolve a job-relevant requirement, the platform may ask AgentOrbit to convert the ambiguous requirement into the existing structured filter schema. The response must be schema-validated, include source text/provenance, and never introduce a filter type that is not already allowed by the platform schema/policy.

### 12.4 Candidate matching

Candidate eligibility is evaluated from structured filters and current candidate profile values. Total years of experience is derived from employment history. Protected demographic/self-identification data is not an eligibility input.

Each match record should preserve enough explanation to answer “why was this candidate considered eligible/ineligible?” without exposing AI chain-of-thought.

---

## 13. Application flow discovery (“blueprinting”)

### 13.1 Goal

Before submitting real candidate applications to a newly discovered job/application-flow version, the platform creates a reusable application blueprint. The blueprint represents the pages, controls, conditional branches, authentication flow, candidate-schema mappings, subjective questions, and final submission path.

### 13.2 Safe discovery session

Use a synthetic/dummy profile dataset to explore the form up to the final submission boundary. Prefer portal-provided test/sandbox paths where available. A discovery run should not intentionally create a fake application submission to a real employer merely to learn the form.

### 13.3 Browser control interface

The AI does not receive arbitrary Playwright code execution. It receives a documented tool protocol with strict JSON schemas such as:

- inspect current page/URL/title
- request a screenshot
- request structured DOM/form-control summary
- click a permitted element
- fill/select/check a permitted control
- navigate/back
- request recent portal-related email through the mailbox broker when testing authentication behavior with an authorized test identity
- report discovered field semantics
- declare conditional branch
- declare completion or blocked state

The backend validates every tool request, executes the deterministic Playwright action, then returns structured results/screenshots to the model.

### 13.4 Conditional fields

Discovery must explore relevant option branches because selecting one answer may reveal additional fields. The blueprint stores branch conditions and dependent fields so later workers can determine the correct path from a candidate’s structured data.

### 13.5 Profile-schema mapping

When an application control semantically matches a the platform candidate schema field—name, phone, dates, education, employer, location, authorization, etc.—store a mapping to the schema field definition, not to a specific candidate’s value.

Later workers resolve the actual candidate value at execution time.

### 13.6 Subjective questions

Questions that cannot be answered through a deterministic profile mapping are classified as subjective.

For each subjective question:

- generate/store one generic answer suitable for Free users when possible;
- for Premium users, generate a candidate-specific answer based only on authorized relevant candidate profile data;
- apply length constraints from the portal field;
- store question fingerprint/version so unchanged questions do not trigger unnecessary generation.

If the AI provider is rate-limited while preparing Premium personalized answers, those applications wait/requeue for the next eligible generation window rather than silently degrading Premium users to the generic Free answer.

### 13.7 CAPTCHA detection

Discovery records whether and where a CAPTCHA appears. In v1, any application requiring CAPTCHA is marked `captcha_required` and is excluded/skipped because CAPTCHA support is disabled by feature flag.

---

## 14. Candidate-specific portal authentication

Job portals may require account creation, password login, OTP, or password reset. The candidate authorizes the platform to use the connected Gmail account for the automated application process.

For each candidate+portal identity:

1. reuse a known encrypted portal credential if present and valid;
2. if no credential is known, detect whether the account exists through the portal’s normal flow;
3. use password reset where appropriate and authorized;
4. retrieve reset/OTP messages through the scoped mailbox broker;
5. create an account if the portal indicates no account exists;
6. generate strong unique passwords where the platform must create one;
7. store reusable portal credentials encrypted at rest;
8. never expose raw credentials to the browser client, logs, analytics, or admins.

OTPs/reset tokens are ephemeral. Credentials are accessible only to the current candidate’s authorized application worker.

---

## 15. Application queue model

### 15.1 Cycle snapshot

After a discovery cycle and job-to-filter translation completes, the platform creates application queue items from the then-current matching candidate set. This prevents a constantly shifting queue during worker execution.

Before final submission, a worker performs a cheap revalidation that the candidate is active, required profile fields still exist, the candidate has not already applied to the same job, and the job has not been marked closed.

### 15.2 Premium queue

Each Premium candidate has a logically independent queue. Every matching eligible role may be added subject to owner-configured per-user/per-cycle caps. Worker concurrency for Premium queues is configurable globally and/or per plan.

Premium applications use the configured Premium model tier for candidate-specific subjective answers.

### 15.3 Free shared queue

All Free candidate applications enter a shared/public queue designed to minimize platform compute. Free candidates compete fairly for the limited shared worker capacity.

The owner configures:

- maximum Free applications per candidate per cycle/time window;
- public queue worker concurrency;
- total public queue capacity;
- fairness rule.

The default fairness rule prioritizes candidates who have never had an automated application or whose last successful application is oldest, while still requiring job eligibility.

### 15.4 Queue item lifecycle

Suggested states:

- queued
- waiting_for_blueprint
- waiting_for_ai_answer
- ready
- running
- applied
- skipped_job_closed
- skipped_duplicate
- blocked_captcha
- blocked_candidate_action
- rate_limited
- failed_retryable
- failed_terminal
- cancelled

### 15.5 Failure handling

Each application execution has a configurable wall-clock budget; default target around two minutes for the deterministic submission phase. It must have a bounded step count as well as a time limit to prevent loops.

Failures never cause instant unbounded retries. Retryable failures use controlled backoff/requeue. AI/provider rate limits move work to a waiting state. After configured retries, the queue proceeds to other candidates/jobs instead of becoming stuck.

### 15.6 Idempotency and duplicate prevention

Store a compact application ledger with candidate ID, normalized job/source ID or fingerprint, attempt state, timestamps, and relevant external confirmation/reference when available. This storage is intentionally small and is required to prevent duplicate applications and support statistics/debugging.

---

## 16. Browser worker execution model

Production browser automation should run as an isolated, scale-to-zero containerized worker rather than making the Next.js web process responsible for Chromium. The preferred Azure target is **Azure Container Apps Jobs (Consumption)** because each execution can run one bounded application/discovery task, has explicit timeouts/retries/parallelism, scales to zero, and receives a recurring monthly free grant.

Use Playwright as the browser automation library. A Playwright-compatible Chromium container executes application blueprints and learning sessions. Keep application-site adapters and deterministic blueprint execution reusable outside Azure so the same worker can run locally in Docker.

Short API/orchestration operations remain in Azure Functions. One application attempt is one independently retryable worker job. Within that job, browser state stays local to the job so the application does not pay repeated cold-start/browser-start cost for every single click.

This slightly differs from a “one serverless function per browser action” design because preserving one bounded browser session per application is materially more efficient and reliable while still satisfying the requirement that unrelated applications never share a long-running server invocation.

---

## 17. AI provider and token-efficiency contract

### 17.1 Provider

Use only the AgentOrbit serverless circular failover proxy specified by the product owner. It exposes an OpenAI-compatible chat-completions API and supports multimodal image/file passthrough. Configure:

- `AGENTORBIT_BASE_URL`
- `AGENTORBIT_API_KEY`
- admin-configurable model identifiers for Free/generic and Premium/personalized use cases where supported by the proxy

Use the maintained OpenAI TypeScript client configured with the custom base URL rather than building an HTTP client from scratch.

### 17.2 Token reduction

The system should minimize model calls and prompt size by:

- extracting form structure deterministically before asking the model;
- passing only relevant profile fields;
- using application blueprints;
- reusing generic answers;
- using compact JSON tool schemas;
- requesting screenshots only when needed;
- cropping/downsizing visual context when sufficient;
- not sending mailbox data unless requested by the current tool action;
- caching versioned job/question analysis;
- validating outputs before persisting.

### 17.3 Model quality expectation

The UI/pricing copy can state that Premium may use a stronger model tier and therefore can achieve better success on ambiguous forms and more tailored subjective answers. No model should be presented as guaranteeing successful application submission or hiring outcomes.

---

## 18. Payments and commercial configuration

### 18.1 Provider and trust model

Dodo Payments is the only v1 payment implementation. Do not add a fallback processor implicitly.

The browser never supplies a trusted Dodo product ID, price, customer email, commission, or entitlement. It submits internal identifiers; the backend resolves the authenticated identity and immutable local commercial snapshot, then calls Dodo using server-side configuration.

Checkout redirects are not proof of payment. Verified Dodo webhooks/provider reconciliation drive payment, subscription, refund, and entitlement state.

### 18.2 Owner-managed Dodo integration

The system owner configures the single Dodo merchant API key, webhook key, and test/live mode through Admin → Integrations. Those credentials are encrypted at rest and are never returned by read APIs.

Dodo credentials are not plan environment variables. The deployment encryption master key remains a deployment secret because it must exist before the owner can use the control plane.

### 18.3 Plans are created through owner/admin UI

Plans, prices and billing periods are database-driven. Environment variables are not the commercial control plane.

A logical plan contains one or more immutable versions. A plan version snapshots:

- audience (`candidate` or `recruiter`);
- billing mode (`free`, `one_time`, `recurring`);
- price in integer minor units;
- ISO currency;
- recurring interval unit and count;
- trial days where supported;
- entitlements/limits;
- provider synchronization status;
- Dodo product reference for paid versions;
- purchasable/retired timestamps.

Recurring periods use Dodo's supported interval units `Day`, `Week`, `Month`, or `Year` with an integer count, allowing configurations such as every 14 days, every 3 weeks, every 2 months, or every year. Do not hard-code monthly/yearly.

Changing price, currency, cadence, or materially changing entitlements creates a new version. Existing subscribers remain linked to the version they purchased unless an explicit migration/upgrade is performed. Historical versions are not edited in ways that rewrite an existing customer's contract.

When an owner creates a paid plan, create the local version first and synchronize it to Dodo. Until sync succeeds, the plan version is non-purchasable. A Dodo failure leaves a visible sync error rather than partially enabling checkout.

### 18.4 Candidate plan defaults

The initial candidate experience presents two owner-configurable logical plans:

**Free**

- shared/public application queue;
- owner-configurable maximum applications per period/cycle;
- generic stored subjective answers;
- standard configured model tier used only when platform AI is needed.

**Premium**

- personal logical queue;
- configurable higher worker allocation/concurrency;
- candidate-specific subjective answer generation;
- configurable stronger model tier;
- owner-configurable application caps if infrastructure requires them.

These are default commercial definitions, not code constants. Owners can create replacement/future plan versions and mark plans `enabled`, `disabled`, or `coming_soon` through the UI.

### 18.5 Recruiter commercial model

The owner can create recruiter plans using the same plan/version mechanism, including:

- one-time outreach/contact entitlement;
- recurring recruiter subscription;
- plan-specific contact/search limits/features;
- trial/promotion effects through coupons.

### 18.6 Coupons and promotions

Admins with permission can create coupon/promotion configurations with:

- code;
- eligible persona/product/plan/version;
- percentage or fixed discount where supported;
- trial/free-access effect where supported;
- validity start/end;
- maximum total redemptions;
- maximum redemptions per account;
- subscription cycle count where relevant;
- enabled/disabled state.

Coupon expiry prevents new redemption but does not retroactively remove an entitlement/subscription already granted according to its terms. Historical coupon redemptions are immutable.

### 18.7 Background-verifier commission model

The intended economic model is Dodo-only and has two financial legs:

1. a verifier publishes an offering with base unit price/currency;
2. the owner configures an active commission policy;
3. the platform snapshots the quote, including verifier base subtotal and platform commission;
4. after Dodo approval for this BGV commercial model, the requester pays the total through the platform owner's single Dodo merchant checkout;
5. Dodo processes/refunds/reconciles the customer payment and performs normal merchant settlement to the owner's approved payout account(s);
6. the assigned verifier performs the requested checks;
7. a valid terminal **Approved or Rejected** outcome can make the verifier base amount payable, subject to consent/SLA/refund/fraud rules;
8. payable items are grouped into a one-verifier/one-currency Dodo payout batch;
9. when Dodo provides/approves a third-party provider-disbursement interface for the merchant, the platform submits that batch back through Dodo using a Dodo recipient reference;
10. Dodo's returned disbursement/payout ID and status are reconciled until paid, failed, or held.

The platform commission remains with the owner. The application does not implement a general stored-value wallet and does not silently fall back to another payment processor or an off-platform transfer.

### 18.8 Commission calculation and snapshots

All money uses integer minor units.

The commission policy can support percentage basis points, optional fixed amount, optional minimum/maximum, currency scope and effective dates. For base subtotal `B`, percentage `p` basis points and fixed amount `F`:

`raw commission = round(B × p / 10000) + F`

Apply configured min/max bounds. Customer subtotal before Dodo tax is `B + commission`. Verifier gross payable is normally `B`; Dodo customer-payment fees, merchant-settlement fees, FX, taxes, and future verifier-disbursement fees are separately reconciled rather than silently deducted from the verifier unless a future explicit verifier contract/policy says otherwise.

The verifier offering price and commission policy used for a quote are snapshotted. Later price/commission changes affect only new quotes.

For bulk requests, base and commission amounts are deterministically allocated per candidate so partial cancellation/refund does not create rounding drift. Per-item allocations must sum exactly to the original aggregate quote.

### 18.9 Two independent Dodo BGV capability gates

BGV customer collection and BGV provider disbursement are separately controlled.

**Collection capability:** Dodo must approve charging requesters for the exact third-party BGV service model. The owner records approval evidence/reference plus the configured Dodo one-time dynamic-pricing product and allowed amount bounds. Candidate/recruiter SaaS billing remains independent of this gate.

**Provider-disbursement capability:** Dodo must separately support paying registered BGV providers from the merchant's Dodo relationship. The owner records approval/API-access evidence, but payout submission is executable only when the Dodo adapter has a real supported provider-recipient/disbursement API contract.

Research verified on 2026-09-10 found that Dodo's public docs/official TypeScript SDK expose merchant payout settlement/read APIs and multiple bank payout accounts for the same verified business, but do not publicly document a merchant-initiated third-party disbursement API. Therefore the repository models the desired Dodo-only second leg but intentionally blocks submission rather than inventing an undocumented endpoint.

When Dodo provides a public/private/partner interface, implement it only behind `DodoVerifierDisbursementProvider`. Do not redesign ticket economics or introduce another processor.

Where Dodo approves BGV collection, one Dodo one-time Pay What You Want/dynamic-pricing product may be configured so the backend supplies each immutable quote amount programmatically instead of creating a new product per ticket. Product ID and min/max amount bounds are owner/admin configuration, not source constants.

### 18.10 Verifier recipient and payable lifecycle

A verifier payout profile records provider `dodo`, the external Dodo recipient/account reference supplied by the applicable Dodo disbursement capability, recipient onboarding/status, country, and approved payout currency. The system must not repurpose the owner's merchant payout accounts as verifier recipients unless Dodo explicitly documents that use.

Customer payment success and verifier earning are different events. Recommended ticket payable states include `not_earned`, `payable`, `allocated`, `paid`, `held`, and adjustment/reversal handling. A safe default earning condition is that the verifier completed the scoped work before SLA/deadline, supplied mandatory evidence/reasoning, and closed the ticket with a valid `approved` or `rejected` outcome.

Payout batches contain only one verifier and one currency. Creating a draft atomically allocates its ticket payables. Each batch has a stable idempotency key, a snapshotted Dodo recipient reference, provider payout/disbursement ID, provider status, failure diagnostics, requested timestamp and settlement timestamp. Cancelling an unsubmitted draft returns its lines to `payable`.

If the verifier's recipient reference changes before submission, cancel/recreate the draft instead of silently retargeting an existing financial batch.

A paid batch is immutable. If a refund/dispute occurs after verifier payout, create a signed verifier balance adjustment for future earnings or controlled resolution. Never rewrite an already-paid payout record.

### 18.11 Global payout and refund/dispute edge cases

Do not advertise verifier payouts as universally global merely because Dodo serves many countries. Recipient KYC/KYB, destination countries, currencies, transfer rails, minimums, fees, FX, tax documentation, sanctions restrictions, and payout timing must come from the actual Dodo provider-disbursement capability once available. These are provider/configuration data, not source constants.

The payment domain must handle quote expiry, abandoned/duplicate checkout, pending/failed/succeeded payment, denied/withdrawn candidate consent, partial bulk cancellation, verifier inability to serve, SLA refund eligibility, partial/full refund, refund before/after verifier earning, refund while payout is processing, refund after payout, chargeback/dispute, verifier suspension, recipient change, Dodo payout failure/hold/rate limit/timeout, offering/commission changes after quote, currency mismatch, and webhook duplication/out-of-order delivery.

If a payout submission result is uncertain, reuse the same idempotency key and reconcile; do not create a second payout batch that could double-pay the verifier. Merchant-settlement payout events and verifier-disbursement events are distinct concepts and must never be conflated.

All financial transitions are idempotent and auditable.

---

## 19. Admin and owner dashboard

The admin dashboard should be organized around operational modules rather than a single settings page.

### 19.1 Dashboard modules

- Overview / platform statistics
- Users
- Reports & moderation
- Candidate field schema
- Plans & entitlements
- Coupons/promotions
- Payments/refunds
- Background-verifier approvals/services/policies
- Verification SLA/freshness settings
- Job-feed provider & synchronization health
- Discovery/application cycles
- Queue and worker controls
- AI/model configuration (non-secret model IDs/feature behavior)
- Feature flags
- Admin roles/permissions
- Audit log

### 19.2 Configuration examples

The owner must be able to change without code:

- Free application cap
- Premium application cap
- public queue concurrency
- premium queue concurrency
- enabled/coming-soon plan state
- recruiter one-time price/subscription products
- commission percentage/fixed fee rules
- coupon rules
- verification expiry/freshness
- verification default deadline
- whether requester deadline choice is enabled
- enabled BGV payment provider/feature
- CAPTCHA support feature flag (off in v1)
- job-feed provider/base URL and health settings
- discovery-cycle schedule and freshness window
- generic/Premium model identifiers
- profile field definitions and states

Secrets such as Google client secrets, Dodo API keys, encryption master keys, and AgentOrbit client keys remain deployment/environment secrets rather than ordinary database settings visible in the admin UI.

---

## 20. Statistics and analytics

Store aggregate and operational metrics without storing unnecessary sensitive content.

### 20.1 Platform metrics

At minimum:

- total/active candidates
- candidate count by active plan/version and entitlement tier
- current verified-candidate count
- recruiter count
- verifier count
- job-feed provider health
- active jobs synchronized by cycle
- applications queued/running/applied/failed/blocked
- application success rate by destination provider/domain and blueprint version
- queue age and throughput
- outreach recipient/message counts
- BGV ticket volume/status/SLA/refund rate
- subscription/one-time payment/coupon metrics
- gross platform revenue/commission ledger totals where applicable
- AI request count, error/rate-limit count, latency, and model tier; do not log sensitive prompts by default

### 20.2 Candidate metrics

- profile completeness
- application count by status/time period
- last successful application time
- verification state/freshness
- recruiter outreach count over time

### 20.3 Recruiter search metrics

Every search shows result count. Search telemetry may store filter categories and aggregate result counts for product improvement, but avoid logging protected/sensitive values or full free-text candidate content unnecessarily.

---

## 21. UX and responsive design requirements

### 21.1 General

- Mobile-first and fully responsive across phone, tablet, laptop, and wide desktop.
- Keyboard accessible and screen-reader friendly.
- Clear loading, empty, success, partial-success, and failure states.
- Destructive and financially consequential actions require confirmation.
- Long operations show durable status rather than forcing users to keep a page open.
- Every paid action displays what the user is buying before checkout.
- Verification trust indicators show scope and date, not merely an unexplained checkmark.
- Candidate profile editing clearly distinguishes public/recruiter-visible, application-only, and verification-evidence information.

### 21.2 UI library

DaisyUI is the sole component library. Tailwind utilities may be used for layout/responsiveness/composition, but do not introduce a second component system.

The global CSS file must remain exactly:

```css
@import "tailwindcss";

@import "katex/dist/katex.min.css";

@plugin "daisyui" {
  themes:
    dracula --default --prefersdark,
    cupcake,
    retro,
    coffee,
    light,
    dark;
}

@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
}
```

No additional handcrafted global CSS should be required. Build visual behavior through DaisyUI component classes, Tailwind utilities, and component-local attributes/classes.

---

## 22. Recommended technical stack

Use current stable mutually compatible versions rather than pinning this PRD to a version number that may be stale when Astra executes it.

### 22.1 Application

- **TypeScript** end to end
- **Next.js App Router** for the web application, deployed as a static export where practical so Azure Static Web Apps Free can host it without coupling product behavior to the hybrid Next.js preview runtime
- **React**
- **Tailwind CSS**
- **DaisyUI**
- **Biome** for formatting and linting
- **pnpm** for dependency management/workspaces
- **Zod** for runtime schema validation and integration contracts
- **React Hook Form** for large metadata-driven profile forms

### 22.2 Data

- **Azure SQL Database** using the ongoing free database offer where available, configured to auto-pause rather than bill when the monthly free limit is exhausted unless the owner explicitly opts into paid overage
- **Prisma ORM** for type-safe relational access and migrations; Prisma supports Azure SQL/Microsoft SQL Server
- targeted parameterized SQL for specialized full-text/indexed queries where ORM abstraction is insufficient

Use relational tables for dynamic field definitions/values, queues, application ledgers, verification snapshots, entitlements, and audit history. Do not make the core data model dependent on schemaless document storage.

### 22.3 APIs and jobs

- **Azure Functions Consumption** for short HTTP endpoints, OAuth callbacks, webhooks, scheduled/orchestration tasks, and narrow integration brokers. Keep functions small and stateless.
- **Azure Container Apps Jobs Consumption** for bounded browser/application and discovery workers. Scale to zero.
- **Playwright** for browser automation.

Azure Functions Consumption currently includes a recurring free grant, but its required storage account is billed separately. Infrastructure should therefore create only the minimum storage resources/operations necessary and expose cost guards.

### 22.4 AI

- user-specified **AgentOrbit** OpenAI-compatible serverless failover proxy only
- maintained **OpenAI TypeScript SDK** pointed to the AgentOrbit `baseURL`
- no LiteLLM

### 22.5 Google

- **Google Identity Services / OpenID Connect**
- maintained **googleapis/google-auth-library** packages for Gmail/OAuth server integration

### 22.6 Payments

- **Dodo Payments official JS/TS SDK** for supported platform-owned SaaS billing
- `PaymentProvider` interface around all payment business logic
- **Dodo-only verifier-disbursement adapter** reserved behind a capability boundary until Dodo exposes/approves the required third-party payout interface

### 22.7 Search/normalization

- deterministic normalization helpers in shared core code
- a maintained fuzzy library such as **Fuse.js** for bounded vocabulary/option matching
- Azure SQL indexed/full-text strategy for scalable recruiter keyword search rather than loading all candidates into the browser

### 22.8 Tests

- **Vitest** for unit and service-level tests
- **Playwright Test** for end-to-end browser testing
- **MSW** or equivalent maintained request mocking for deterministic Google/Dodo/AgentOrbit contract tests

### 22.9 Infrastructure and CI/CD

- **Terraform** with AzureRM/AzAPI only where required
- **Provider-neutral CI command (`npm run ci`)**, with provider adapters optional
- **Provider-neutral OCI registry** for worker images; use an operator-supplied image target or CI-provided registry metadata rather than a hard-coded source-hosting registry
- CI-to-Azure **OIDC/federated authentication** where practical rather than long-lived Azure secrets

---

## 23. High-level modular architecture

Keep the repository monolithic in ownership but modular in code boundaries. A practical workspace layout is:

- `apps/web` — Next.js UI
- `apps/api` — Azure Functions handlers
- `apps/worker` — Playwright/browser worker entry points
- `packages/domain` — product entities, policies, state machines, matching logic
- `packages/db` — Prisma schema/repositories/migrations
- `packages/integrations-google`
- `packages/integrations-payments`
- `packages/integrations-ai`
- `packages/integrations-job-feed` — FreeHire/default upstream job-feed adapter and normalized provider contract
- `packages/contracts` — Zod schemas/tool messages/API DTOs
- `packages/ui` — reusable DaisyUI compositions without custom CSS framework
- `infra/terraform`
- `tests/e2e`
- `scripts`

The exact folder names may vary, but the dependency direction should remain clean: UI/API/worker depend on domain/contracts; domain logic does not import Azure, Dodo, Google, or Playwright SDKs directly.

---

## 24. Authorization and data-security expectations

### 24.1 Server-side authorization

Every backend operation validates identity, persona, entitlement, resource ownership, and scoped permissions. UI route guards are convenience only.

### 24.2 Gmail/OAuth tokens

Refresh/access tokens are encrypted at rest. Tokens and raw third-party credentials are never logged. Token revocation/disconnect state is handled explicitly.

### 24.3 Portal credentials

Portal passwords are encrypted using application-level envelope encryption with a deployment secret. The architecture should permit moving the master secret into Azure Key Vault later without changing credential-domain APIs.

### 24.4 AI isolation

Every AI job carries explicit candidate/job IDs and a capability set. Tool handlers re-check that the AI session is allowed to access that candidate, job, mailbox query, screenshot, or browser session. No tool accepts arbitrary database queries or arbitrary filesystem/network access.

### 24.5 Verifier isolation

BG verifier access exists only while an active consented ticket grants it. Ticket closure revokes access. Verifiers never receive a platform-wide candidate-search feature.

### 24.6 Recruiter data visibility

Recruiters see only candidate fields marked recruiter-visible and allowed by product policy. Sensitive demographic/self-identification fields remain candidate/application-only regardless of generic “filterable” metadata settings.

### 24.7 Audit

Audit at minimum:

- admin setting/role changes
- verification result/status changes
- payment/refund entitlement transitions
- sensitive data access grants/revocations
- user bans/suspensions
- portal/worker feature-flag changes

Do not put secrets, complete Gmail bodies, resume contents, or evidence-document contents in audit logs.

---

## 25. Demo mode and deterministic test mode

### 25.1 Demo mode

Demo mode must show the real UI/components/flows without requiring authentication or production external services. It uses a separate demo data adapter and seeded synthetic records.

For a browser-only showcase, use a maintained SQLite/WASM approach so demo data can live locally in the browser/session without exposing Azure SQL credentials. The same UI/domain contracts are used; only auth and data/integration adapters change.

Demo mode must be visually obvious and unable to call live Gmail, payment, or job-application endpoints.

### 25.2 Automated test mode

Automated tests use a separate test database and fake integration adapters. The test environment must be able to cover almost all deterministic behavior without a real Gmail account, Dodo account, or AgentOrbit request.

Contract tests for external providers can be run separately with sandbox/test credentials when explicitly configured.

---

## 26. Local development environment

Do not use Nix/flake workflows. Use **Docker Compose Watch** as the standard local environment.

The local stack should include:

- web app
- Azure Functions API runtime
- worker container
- local SQL-compatible database/resource emulation
- deterministic mock external services
- **floci-az** as the Azure emulator for supported Azure resources

floci-az currently provides local emulation for Azure SQL, Functions, storage, Entra/Graph, Key Vault, queues/messaging and other Azure APIs, and supports Terraform/AzureRM-compatible ARM emulation. Use it wherever it provides useful parity.

Azure Container Apps Jobs are not currently listed among floci-az’s emulated services. Therefore local end-to-end worker behavior should execute the exact worker image as an ordinary Docker one-shot job, while Terraform for the production-only Container Apps resource is validated through `terraform validate/plan` and production schema checks. Do not pretend an emulator covers a service it does not emulate.

Required developer commands should be simple and documented, for example:

- `docker compose watch` — start/watch the full local stack
- one command to seed/reset demo/test data
- one command to run unit/integration tests
- one command to run Playwright E2E tests
- one command to validate Terraform against local emulation where supported

---

## 27. Azure production architecture and free-tier posture

### 27.1 Web

Use **Azure Static Web Apps Free** for the statically exported Next.js frontend. The free plan currently includes ongoing bandwidth/storage/custom-domain allowances suitable for an early-stage product.

Avoid depending on hybrid Next.js Static Web Apps preview behavior for core server logic. Microsoft currently documents hybrid Next.js as preview and notes limitations including linked Azure service integration. A static frontend calling explicit APIs is simpler and more portable.

### 27.2 Relational database

Use **Azure SQL Database free offer**. Microsoft currently documents 100,000 serverless vCore-seconds, 32 GB data, and 32 GB backup storage free per database each month for the lifetime of the subscription, with an option to auto-pause until the next month when free compute is exhausted. Select the no-surprise/auto-pause behavior by default.

### 27.3 Short serverless APIs

Use **Azure Functions Consumption**. Current recurring free grant is 1 million executions and 400,000 GB-s/month per subscription, but its storage account is separately billable. Minimize storage transactions/resources and expose billing alerts/guardrails.

### 27.4 Browser workers

Use **Azure Container Apps Jobs Consumption**. Current free grant covers the first 180,000 vCPU-seconds and 360,000 GiB-seconds per subscription per month, and jobs incur no usage while not running. Configure explicit timeout, zero/low retry count, and scale-to-zero behavior.

### 27.5 Container images

Use a provider-neutral OCI image reference so the platform does not depend on any source-hosting provider. Manual deployment supplies `WORKER_IMAGE`; CI may compute the same provider-neutral value from its own metadata. Terraform/deployment tooling should configure Container Apps to pull the image securely when credentials are available.

### 27.6 Cost controls

Infrastructure must prefer hard/free limits over silent paid overage where Azure supports the choice. Provide:

- budget/alert configuration where available;
- SQL auto-pause-on-free-limit behavior;
- max worker concurrency;
- max queue sizes;
- max browser execution time;
- scraper cycle frequency controls;
- sampling/retention limits for logs;
- feature flags for costly automation.

The project should be architected to remain useful if a free allowance is exhausted: queued work can wait until capacity returns rather than corrupting state.

---

## 28. Deployment contract

The completed repository must include an idempotent deployment entry point such as `./scripts/deploy.sh` or an equivalent package command.

### 28.1 Preconditions

The command may assume:

- `az` is installed and authenticated;
- Docker is installed for building/pushing worker images;
- Terraform is installed or bootstrapped by the script;
- required third-party credentials are available in environment variables or an ignored deployment env file.

Required external credentials include at least:

- Google OAuth client ID/secret and approved redirect configuration
- Dodo API key/webhook secret for enabled Dodo billing
- AgentOrbit base URL/client key

The script should generate platform-owned cryptographic secrets when missing, rather than asking the user to invent them manually.

### 28.2 First deployment behavior

From the repository root, the deployment command should:

1. run preflight checks and display the active Azure subscription; include CI/source context only when the runtime exposes it;
2. build/test or require a successful test flag according to documented mode;
3. initialize/apply Terraform for the resource group and Azure resources;
4. configure application settings/secrets;
5. build the browser worker image and push it to the resolved OCI registry;
6. deploy/configure Container Apps Jobs with the image;
7. build/deploy the static Next.js frontend;
8. deploy Azure Functions;
9. run database migrations;
10. configure Dodo webhook endpoint information where API-supported or print the single external configuration action that cannot be programmatically completed;
11. leave CI-provider setup external to the application, documenting the provider-neutral commands and required Azure authentication;
12. run smoke tests against the deployed endpoints;
13. print the production URL and health summary.

### 28.3 Subsequent deployment

Subsequent runs should be idempotent and perform only required changes. Any CI provider may run the same provider-neutral quality commands and deploy after successful checks.

### 28.4 Terraform state

For the initial single-operator/free-first deployment, support local Terraform state cleanly and never commit it. Also provide an optional remote Azure Storage backend path for teams/CI, explicitly noting that storage transactions/capacity are billed separately from the Functions free grant.

### 28.5 External approval reality

No CLI can automatically create/approve Google restricted-scope OAuth verification or Dodo merchant acceptance. The repository must document these as one-time external account prerequisites. Infra deployment itself should not require manual Azure portal configuration.

---

## 29. CI expectations (provider-neutral)

CI should include:

- dependency install with lockfile enforcement
- Biome check
- TypeScript typecheck
- unit tests
- service/integration tests
- Prisma migration/schema validation
- Terraform fmt/validate
- Playwright E2E against Docker Compose test mode
- worker container build
- secret/log leakage checks where practical

A CI provider should use short-lived/federated Azure authentication where practical. Production deploys should be serialized so two infrastructure/application releases cannot race. CI-provider-specific repository identifiers must not be application environment variables.

---

## 30. Automated testing strategy

### 30.1 Unit tests

Cover deterministic logic heavily:

- normalization
- job requirement range parsing
- candidate matching
- total YOE interval-union calculation
- ranking/contact recency
- dynamic field validation
- PDF URL validation logic through mocked responses
- verification invalidation
- plan entitlement decisions
- coupon validity/use counts
- commission math
- deadline/refund eligibility
- queue fairness/idempotency
- RBAC authorization policies

### 30.2 Integration tests

Cover:

- repositories/migrations against SQL Server-compatible test environment
- Gmail adapter contracts using mocks
- Dodo webhook signature/event idempotency using fixtures
- AgentOrbit client schema validation using mock server
- job-feed provider normalization, caching, health, and continuity contract
- payment-provider abstraction swapability

### 30.3 End-to-end Playwright tests

Seed synthetic candidate, recruiter, verifier, admin, job, and ticket fixtures. Required E2E flows include:

- candidate onboarding/profile completion
- admin creating/enabling/mandating/disabling fields
- recruiter filter/search/top-N selection/outreach
- recruiter blacklist behavior
- candidate reply to initiated thread in mock Gmail mode
- BGV self-request
- recruiter BGV request for multiple selected candidates
- candidate consent
- verifier needs-information/complete-discrepancy/complete-verified
- verification becoming stale after candidate edit
- payment checkout return + authoritative webhook entitlement update
- coupon expiry/use limits
- report/moderation/ban
- free shared queue fairness
- Premium personal queue isolation
- application blueprint mapping and deterministic submission against a local fake job portal
- blocked CAPTCHA path
- AI rate-limit path
- browser worker timeout/loop protection
- account deletion

### 30.4 Local fake job portal

Include a deterministic test portal served locally with multiple pages and branches:

- account login/create/reset
- OTP fixture path
- static profile fields
- select option revealing conditional field
- file upload field
- subjective question
- final confirmation
- CAPTCHA fixture that signals blocked without attempting bypass

This allows automated validation of the complete automation system without touching a real employer portal.

---

## 31. Obvious edge cases and required behavior

The implementation must explicitly handle at least the following:

### Identity/account

- same Google account tries to register under another persona;
- same normalized mobile number is already active;
- Google email changes for the same `sub`;
- OAuth refresh token revoked;
- Gmail scopes partially revoked;
- deleted account later re-registers;
- suspended/banned user attempts reconnect.

### Dynamic profile

- admin disables a field containing existing data;
- admin makes a field mandatory for existing candidates;
- enum option removed while candidates still use it;
- PDF URL expires or stops returning PDF;
- profile edit happens after queue snapshot but before application;
- overlapping employment periods;
- missing/unknown end date for current role.

### Recruiter search/outreach

- zero candidates match;
- N exceeds match count;
- duplicate candidates selected;
- recruiter blacklist removes a currently selected candidate;
- Gmail send quota/rate limit occurs mid-batch;
- one recipient send fails while others succeed;
- candidate deleted/suspended between selection and send;
- payment succeeds but browser return is lost; webhook still grants entitlement.

### Background verification

- candidate refuses/does not provide consent;
- evidence URL expires during ticket;
- verifier requests more information near deadline;
- deadline passes during in-review state;
- payment refund is pending/failed;
- verifier account suspended with open tickets;
- candidate edits one of several verified claims;
- verifier attempts to access candidate after closure;
- duplicate verification request for the same current claim;
- entered email does not map to a registered candidate;
- one candidate in a multi-request batch cannot proceed.

### Job discovery/matching

- same role appears through multiple URLs;
- role changes requirements after blueprint creation;
- role disappears/closed after queue creation;
- job has no candidate matches;
- job description has ambiguous or conflicting experience requirements;
- salary missing;
- remote role still has country authorization restriction;
- deterministic parser and AI fallback disagree.

### Automation

- portal DOM changes invalidate selectors;
- login flow changes;
- portal sends delayed OTP;
- Gmail API rate limit;
- AgentOrbit/provider rate limit;
- model returns invalid JSON/tool request;
- browser crashes;
- application reaches time/step limit;
- CAPTCHA encountered;
- upload link unavailable;
- final submit confirmation cannot be observed;
- duplicate retry after network timeout around submission boundary.

At the final submission boundary, use idempotency evidence wherever the portal exposes it. If a network error makes submit outcome uncertain, mark the attempt `submission_unknown`/manual-review-like terminal state rather than immediately retrying and risking a duplicate.

---

## 32. Product state machines and invariants

Astra should encode key workflows as explicit state machines/policies, not scattered booleans.

Critical invariants:

- one Google `sub` → one active platform identity;
- one normalized active mobile number → at most one active identity where uniqueness is enabled;
- one identity → one marketplace persona;
- recruiter cannot access non-visible candidate fields;
- verifier cannot access candidate data without active consented ticket;
- closed verification result cannot be silently edited;
- protected demographic data cannot affect recruiter filtering/ranking/matching;
- no candidate can apply twice to the same normalized job unless a controlled admin/manual override explicitly resets the duplicate guard;
- payment entitlement changes are driven by verified server/webhook state;
- AI cannot request data outside the current capability context;
- no application worker can exceed its configured time/step budget;
- Shared/personal queue behavior is deterministic from the active plan entitlement at queue creation/revalidation time;
- CAPTCHA-required applications do not execute in v1.

---

## 33. Definition of Done

the platform is complete for v1 when all of the following are true:

1. A new user can authenticate with Google, choose a persona, and cannot reuse the same Google identity/email or controlled mobile number for another persona.
2. Candidate profile fields are admin-defined and support Enabled/Disabled/Mandatory states, types, validation, search/visibility metadata, and PDF-link validation.
3. Candidate profile supports the core employment/education/location/authorization/preferences/evidence information and automatically calculates total YOE.
4. Recruiters can filter/search candidates, see counts, receive explainable ranking, blacklist locally, select top N, purchase/use required entitlement, and send individualized Gmail-backed outreach.
5. Candidates can read/reply to recruiter/verifier-initiated email threads in the platform without an internal chat database.
6. Background verifiers can list services/regions/prices, receive consented tickets, access only scoped candidate data, verify claim-by-claim, request information, complete with mandatory explanations, and lose access on closure.
7. Candidate edits stale only affected verification attestations while preserving historical records.
8. Dodo Payments integration handles candidate/recruiter supported checkout/subscription/discount/refund/webhook/customer-portal flows through the payment abstraction.
9. BGV collection and Dodo provider disbursement are separately feature-gated; product logic already supports commission, recipient, payout-batch, idempotency, and settlement ledgers without another processor.
10. Active jobs synchronize from the configured external job-feed provider; FreeHire is the default v1 provider and its base URL is replaceable without domain changes.
11. Job descriptions translate to structured filters deterministically first, with schema-constrained AI fallback.
12. Application blueprints can be created against the local fake portal, including conditional fields and schema mappings.
13. Shared and personal queues behave according to the active plan entitlements and configurable limits/fairness/concurrency.
14. Deterministic Playwright workers can submit local test applications using candidate data, generic/Personalized subjective answers, portal auth fixtures, and bounded execution.
15. CAPTCHA-required tasks are detected and skipped in v1.
16. Rate limits, invalid AI responses, browser failures, revoked Gmail tokens, and portal changes degrade gracefully without infinite loops or queue blockage.
17. Admin can configure plans, coupons, schema, job-feed synchronization, queues, verifier policies, feature flags, roles, moderation, and relevant commercial settings.
18. Platform/candidate/business statistics are recorded and displayed.
19. Demo mode works without external auth/services using synthetic data and the real UI.
20. Unit, integration, and Playwright E2E suites pass locally in Docker Compose test mode.
21. Terraform validates; floci-az is used for supported Azure local parity; the worker image runs locally as the equivalent one-shot job.
22. Provider-neutral CI commands run quality/test/build checks and can deploy through short-lived Azure authentication.
23. One documented CLI deployment entry point provisions/deploys Azure resources, Functions, Static Web App, SQL migrations, and worker jobs from an authenticated terminal after external provider credentials are supplied.
24. A production smoke test verifies web health, API health, database connectivity, payment webhook endpoint, and worker start/finish path.
25. The repository contains clear README/operator documentation for local run, testing, environment variables, deployment, rollback, data migration, and external approval prerequisites.

---

## 34. Roadmap after v1

Potential later milestones, implemented only through existing extension points:

- CAPTCHA-compatible/human-assisted handling where permitted; default feature flag remains off until implemented and reviewed.
- Competitive-programming profile integration and verified rank fetching.
- richer candidate application timeline/history UI.
- referral/influencer attribution and commission program.
- recruiter/team organizations with multiple seats and shared campaigns.
- verifier organizations with multiple staff accounts and internal assignment.
- phone OTP verification provider.
- more payment-provider implementations, especially marketplace settlement.
- additional normalized job-feed providers through the existing provider interface.
- application-provider optimizations when generic blueprinting benefits from a maintained specialized adapter.
- candidate-controlled visibility preferences beyond required product policy.
- saved recruiter searches and alerts.
- standardized verifier dispute/recheck workflow.

---

## 35. Research notes that informed architecture choices

These references were checked while converting the source notes into this PRD. Astra should re-check provider documentation at implementation time because cloud/payment policies change.

1. Microsoft Learn — Azure SQL Database free offer: lifetime-of-subscription monthly allowance, currently 100,000 vCore-seconds + 32 GB data + 32 GB backup per free database.  
   https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer?view=azuresql

2. Microsoft Learn — Azure Static Web Apps plans/Next.js support. Hybrid Next.js remains documented as preview with limitations; static export is the lower-risk free-tier hosting model.  
   https://learn.microsoft.com/en-us/azure/static-web-apps/nextjs  
   https://learn.microsoft.com/en-us/azure/static-web-apps/plans

3. Microsoft Azure — Azure Functions pricing: recurring Consumption free grant and note that the required storage account is billed separately.  
   https://azure.microsoft.com/en-us/pricing/details/functions/

4. Microsoft Learn/Azure — Azure Container Apps Jobs and pricing: one-off/scheduled/event jobs, replica timeout/retry controls, scale-to-zero, and recurring Consumption free grant.  
   https://learn.microsoft.com/en-us/azure/container-apps/jobs  
   https://azure.microsoft.com/en-us/pricing/details/container-apps/

5. floci-az — local Azure emulator and Terraform-compatible ARM support.  
   https://github.com/floci-io/floci-az  
   https://floci.io/az/

6. Prisma — Azure SQL/Microsoft SQL Server support.  
   https://www.prisma.io/docs/orm/core-concepts/supported-databases  
   https://docs.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server

7. Google — OAuth restricted scopes, minimum-scope policy, verification/security-assessment requirements, and OpenID `sub` identity guidance.  
   https://support.google.com/cloud/answer/13464325  
   https://support.google.com/cloud/answer/13807380  
   https://support.google.com/cloud/answer/13465431  
   https://developers.google.com/identity/openid-connect/reference

8. AgentOrbit proxy supplied by product owner — OpenAI-compatible serverless circular failover endpoint and multimodal passthrough.  
   https://agentorbit-jade.vercel.app/

9. Dodo Payments — checkout, subscriptions, discounts, refunds, webhooks/customer portal and merchant acceptance policy.  
   https://docs.dodopayments.com/developer-resources/integration-guide  
   https://docs.dodopayments.com/features/checkout  
   https://docs.dodopayments.com/features/transactions/refunds  
   https://docs.dodopayments.com/miscellaneous/merchant-acceptance

10. FTC/Checkr/HireRight/AuthBridge — background-screening workflows, candidate consent, employment/education verification patterns, discrepancy reporting, and supporting documents.  
    https://www.ftc.gov/business-guidance/resources/background-checks-what-employers-need-know  
    https://checkr.com/background-check  
    https://support.hireright.com/en-US/articles/what-is-in-an-employment-verification  
    https://support.hireright.com/en-US/articles/whats-in-education-and-professional-license-verifications  
    https://authbridge.com/checks/education-verification/

---

## 36. Final delivery instruction to Astra

Implement the entire v1 as a production-quality small-team codebase. Preserve the product invariants and modular boundaries in this PRD. Make reasonable UX decisions without adding unnecessary services. Keep the provided global CSS unchanged. Use maintained libraries instead of rebuilding solved primitives. Optimize for deterministic behavior, token reduction, low idle cost, isolated failures, and future provider replacement.

The final output is not complete merely because the UI exists. Delivery includes working local Docker Compose Watch, deterministic demo/test modes, migrations, seeded tests, Playwright end-to-end coverage, Terraform, provider-neutral CI, external integration adapters, production deployment scripts, and a successful CLI-driven Azure smoke deployment path.
