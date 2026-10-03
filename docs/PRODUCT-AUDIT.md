# Product audit and missed-scenario additions

> Historical audit snapshot. Current provider and deployment decisions are defined by the active completion plan and PAYMENTS.md.

**Audit date:** 10 September 2026  
**Status:** Normative. Where this document conflicts with an older statement in `PRD.md`, this document wins.

## Comparable-product learnings incorporated

The market separates high-volume auto-apply products, browser autofill products, recruiter sourcing/search products, and portable verification products. the platform should not copy their UI mechanically; the useful patterns are narrower: portal coverage is a first-class capability/health concept; candidates need caps, exclusions and duplicate prevention; recruiters expect standardized skills plus evidence/context; and reusable verification is more useful when the attestation identifies exactly what was checked and can be shared without rerunning everything.

LinkedIn Recruiter's documented Skills Match combines explicit skills, implicit/contextual evidence, location, standardized synonyms, and similar terminology. the platform adopts the standardization/evidence idea but keeps discovery deterministic and explainable rather than hiding eligibility behind an opaque model. Checkr Profiles demonstrates the usefulness of worker-initiated portable credential verification; the platform therefore versions claim-level attestations and makes stale state explicit rather than presenting a timeless account-level "verified" badge.

Auto-apply competitors and comparison literature consistently expose weaknesses around source coverage, generic answers, duplicate applications, platform limits, and form changes. The platform therefore receives jobs through a replaceable normalized job-feed provider, while application destinations retain independent health state, versioned blueprints, duplicate fingerprints, hard worker deadlines, bounded retry, and a circuit breaker. A synchronized role enters an application queue only after candidate preference, deterministic eligibility, duplicate, freshness, and application-destination health gates pass.

## Added v1 requirements

### Candidate control and trust

Candidates have two independent switches: `recruiterDiscoverable` and `autoApplyEnabled`. Pausing applications must not remove recruiter discoverability, and hiding from recruiter search must not silently stop already-authorized application work unless the user also pauses auto-apply. Account deletion cancels outstanding work.

Candidates can configure excluded employers/domains, excluded role/title terms, target role families, allowed employment types, allowed locations/modes, salary floor, relocation preference, work authorization, notice/start availability, and maximum application cadence where the plan permits. The system must never submit to the candidate's current employer or explicitly excluded organization.

Candidates can view a lightweight application ledger with portal, employer, role title, source URL, status, submitted/attempted time, block/failure reason, and whether the answer set was generic or personalized. This is required for trust and duplicate prevention even if email confirmation also exists.

The application agent cannot invent a legally meaningful attestation, signature, criminal-history response, work-authorization fact, demographic response, salary expectation, relocation decision, conflict-of-interest declaration, or consent. Such answers must map to explicit candidate profile/preferences or to a candidate-configured default such as "decline to answer" where the portal permits it. An unmapped required legal/attestation question produces `needs_human` or `skipped_policy`, never a guess.

### Recruiter legitimacy and outreach quality

Recruiter accounts have an approval state (`pending`, `approved`, `suspended`, `rejected`). Search can be available in a limited preview state, but initiating candidate outreach or purchasing recruiter outreach entitlements requires approval. Admins can record organization name, website/domain, work email/domain evidence, verification notes, and moderation history. This is an abuse/scam control, not a guarantee that every recruiter is legitimate.

Recruiter outreach is one message per recipient/thread even when top-N candidates are selected. BCC-style bulk disclosure is prohibited. The system applies configurable per-recruiter/day and per-candidate/day contact limits, respects Gmail bounce/error feedback where available, and lowers ranking for recently contacted candidates to reduce fatigue. Reports immediately suppress further messaging between the reporter and reported recruiter while moderation is pending when policy says so.

### Job-feed and application-destination operational safety

Job discovery is supplied through the configured `JobFeedProvider`, with FreeHire as the default v1 provider. Application destinations discovered through job records maintain health state, automation capability metadata, blueprint versions, policy review metadata, and a circuit breaker. The application URL supplied by the normalized job record is the entry point for blueprint learning and execution.

No fake application may be submitted as a "dummy" learning application. Form discovery must stop before irreversible submission and avoid creating side effects unless the portal supplies a sandbox/test flow. When safe non-submitting discovery cannot learn the full form, the first real authorized candidate application may learn and execute in one bounded session, then persist a reusable blueprint.

CAPTCHA solving is off in v1. Encountering CAPTCHA, anti-bot interstitials, explicit automation denial, or suspicious authentication challenges stops the attempt and records a blocked reason. Do not attempt evasion.

Portal credentials are per-candidate and encrypted. Generated passwords are high-entropy and stored encrypted. OTPs/reset links are fetched just in time and not retained. The AI model receives action results, not the entire credential vault or Gmail account.

A portal blueprint has a schema/version fingerprint, discovery timestamp, last successful execution timestamp, selectors/semantic targets, conditional branches, mapped the platform fields, subjective questions, and known blocking points. Repeated selector/structure failures mark the blueprint stale and can trip the portal circuit breaker.

### Queue and failure semantics

Job discovery creates a cycle snapshot. Matching and queue creation happen against that immutable snapshot. Each queued item carries an idempotency key derived from candidate identity, canonical job fingerprint and application schema/version. A unique constraint prevents duplicate submissions caused by retries or concurrent workers.

Premium candidates have logically isolated queues; Free candidates share a fair queue with admin-configured candidate/cycle caps. Model throttling for Premium personalized answers defers that work; it does not silently downgrade a promised personalized answer to the generic Free answer unless the admin explicitly configures and discloses such behavior.

Transient failures use delayed bounded retries with jitter. Rate limits never cause immediate retry loops. Permanent failures advance to the next item. Portal-wide correlated errors trip a circuit breaker and pause new work for that portal. Every application has a hard execution deadline, default 120 seconds.

### Verification scope and corrections

Background verification is claim-scoped and consent-scoped. A verifier sees only the requested candidate and only fields/evidence required for the requested verification categories while the ticket authorizes access. Closing a ticket revokes live profile access. The resulting immutable verification record contains values/snapshots, source/method metadata, timestamps, verifier identity, outcome and discrepancy reason; it does not give the verifier an indefinite edit capability.

A candidate edit invalidates only attestations whose verified claim/value/version changed. Older records remain auditable. A correction creates a new review or amendment record; it never rewrites historical verification.

### Privacy boundaries

Protected demographic/self-identification fields are separated from recruiter-searchable fields in metadata. The server refuses to expose or filter them through recruiter APIs regardless of UI behavior. Where downstream job applications ask voluntary demographic questions, a candidate-specific response preference controls the answer; default is no answer/decline when supported.

Public external PDF URLs are accepted only because the product owner explicitly chose link-based storage. The UI warns that anyone possessing the URL may be able to access it. Server validation performs SSRF-safe fetches, rejects private/link-local hosts and unsafe redirects, enforces a size cap, and validates PDF content rather than trusting a `.pdf` suffix. the platform does not mirror the file by default.

### Commercial and launch gates

Dodo Payments is the only payment provider in the current product contract. Its current merchant policy states that hiring/outreach products can require review and that marketplace/pass-through models are restricted/unsupported. BGV customer collection therefore requires explicit Dodo approval. The desired verifier payout is also Dodo-only, but research on 2026-09-10 found no public merchant-initiated third-party disbursement API in Dodo's docs/official TypeScript SDK. The repository therefore keeps provider payout behind `DodoVerifierDisbursementProvider`, records Dodo recipient/payout IDs and idempotency, and blocks submission until Dodo supplies/approves that interface. There is no stored-value wallet and no silent fallback processor.

Google classifies `gmail.modify` as a restricted Gmail scope. Production launch beyond test users is gated on OAuth verification and the security-assessment requirements applicable to server-side handling of restricted data. the platform requests the narrowest implemented scope and does not use `mail.google.com` merely for convenience.

## Sources reviewed

Research references are maintained in `RESEARCH.md` with URLs and retrieval date. They are product inputs, not endorsements and not legal advice.
