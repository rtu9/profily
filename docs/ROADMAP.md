# Roadmap after v1

V1 excludes CAPTCHA solving, competitive-programming rank ingestion, candidate-to-candidate messaging, raw recruiter email export, candidate-side recruiter blacklist, and user BYOK models. RazorpayX verifier disbursement is implemented behind an approval and account-capability gate; it remains unavailable until the owner validates the account, recipient, payout, and webhook path.

Candidate improvements can later include richer application-ledger analytics, interview/calendar integrations, domain-verified recruiter organizations, portable verification-sharing links, portal-specific candidate review checkpoints, profile import helpers, and CP-platform adapters with verified account ownership.

Agent roadmap work may consider CAPTCHA only after portal terms, legal/compliance and provider acceptance review; implementation is not implied by the existing feature flag. Portal adapters should remain individually kill-switchable.
