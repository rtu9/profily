# Security and privacy requirements

the platform processes high-sensitivity employment, identity and verification data. This document is a build contract, not legal advice.

Authentication uses Better Auth with Google OIDC and the immutable provider `sub` as the external identity key. Email is a globally unique product attribute but is not the durable identity key. Better Auth owns OAuth state, PKCE, opaque database-backed sessions, secure cookie signing, and encrypted OAuth token storage. Session cookies are HttpOnly, Secure in production, SameSite=Lax and short-lived. Refresh tokens are encrypted by Better Auth and never sent to the browser or AI.

Google SSO requests only `openid`, `email`, and `profile` scopes. No mailbox integration is active, so the application does not request or retain Gmail mailbox access.

Recruiter APIs must have a hard metadata rule that makes protected fields non-searchable and non-returnable. Protected information includes race/ethnicity, disability, veteran/military status, gender/sexual-orientation/self-identification fields, government relationship/sanctions/export-control disclosures where sensitive, and jurisdiction-specific voluntary demographic surveys. This rule is enforced in domain/server code, not only hidden in UI.

All verifier document/profile access is ticket-derived and category-scoped. A closed ticket removes access immediately. Audit events record privileged access and state changes without logging document content, secrets, tokens, OTPs or full email bodies.

External PDF link validation must resist SSRF: only `https`, DNS/IP validation before each request/redirect, block loopback/private/link-local/metadata ranges, bounded redirects, bounded bytes/time, verify `%PDF-` magic/content, and never execute embedded content. The worker downloads only an application-required artifact and should use a temporary directory cleaned at job exit.

Portal credentials are encrypted per candidate/provider. Workers receive narrowly scoped credential material for the current job and no reusable database key. AI never receives passwords unless a portal action specifically needs the text and the action executor can inject it deterministically instead. CAPTCHA/anti-bot bypass is disabled.

Deletion is a workflow: mark account deleting, block new actions, revoke sessions/tokens, cancel queues, revoke verifier access, delete Google token, remove user profile/application artifacts according to policy, and retain only legally required billing/audit records under a documented retention basis. Provide data export before deletion where feasible.

Use CSP/security headers through `staticwebapp.config.json`, validate every server input with Zod, use parameterized Kysely operations, CSRF protections for state-changing cookie-auth APIs, rate limits for auth/outreach/reporting/webhooks, idempotency for payment/queue endpoints, and redact secrets from logs. The static export permits same-origin inline bootstrap scripts because Next.js emits required hydration/runtime bootstrap code into exported HTML; it does not permit eval or third-party script origins.
