# Security, privacy and legal launch requirements

Status: current product contract, not legal advice

## Identity and sessions

Google OAuth is the user identity path. Use Google's stable provider subject as durable identity key. Email is contact metadata and does not grant authority by itself. First verified Google connection provisions the user and secure session; no separate password registration.

Use OAuth state/PKCE, exact callback and trusted-origin validation, CSRF protections, secure HttpOnly/SameSite cookies and revocable sessions.

## Gmail scope and token protection

Initial Gmail capability uses https://www.googleapis.com/auth/gmail.send only. Google classifies this as a sensitive scope requiring applicable OAuth verification. Do not request gmail.readonly, gmail.modify, gmail.metadata or mail.google.com for v1. Do not read inbox/Sent content or attachments.

Encrypt refresh tokens at rest with authenticated encryption and connection/identity-bound associated data. Keep keys separate from ciphertext and implement key version/rotation. Never send tokens to browser, AI, queues, logs, analytics or admin reads.

Admins may see account email, connection state, usage and operational metadata according to permission. They do not retrieve tokens or read mailbox contents. User prompts/context are private by default.

Google references:
- https://developers.google.com/workspace/gmail/api/auth/scopes
- https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification

## Tenant isolation and authorization

Every user-owned prompt, context, Gmail connection, job, source selection, recipient decision, draft, usage and send record is scoped to the authenticated identity. Resolve user identity from the verified session, never a client-supplied ID.

Use least-privilege roles. Plan tier controls entitlement; role controls authorization. Owner authority is non-delegable. Admin changes to plans, permissions, user status, feature flags and provider settings are audited. Test cross-tenant ID substitution on every API/data path.

## Prompts, AI and research

Treat Markdown, external page content and model output as untrusted. Prompt injection cannot grant tools, secrets, cross-tenant access or send permission. Platform policy remains separate from user prompt. Models receive only necessary context and public source evidence; never OAuth credentials or unrestricted database/mailbox access.

Do not log prompt bodies, personal context, message bodies, recipient lists or secrets. Keep usage metadata and sanitized errors only. Public search results may be cached across users only when provider terms allow; private decisions and generated drafts are never shared.

## Outreach safety

The service supports relevant one-to-one outreach, not indiscriminate bulk campaigns. Require evidence appropriate to the task, recipient deduplication, suppression/opt-out, user pause, abuse reporting, per-user/global caps, circuit breakers and an owner emergency pause.

Do not invent addresses, harvest private contact information, bypass authentication, evade spam filters, rotate sending accounts, use bulk BCC or circumvent provider limits. Gmail acceptance is not proof of inbox delivery.

## Retention and deletion

Store only data needed for work resumption, recent activity, deduplication, suppression and audit. Configure retention for prompts, context, source evidence, lead/contact data, drafts and activity. Delete/revoke refresh tokens on disconnect/deletion. Keep unresolved send outcomes and required audit/security evidence according to documented policy.

Provide disconnect, pause, export and deletion paths. Deletion must stop new jobs, cancel queued work, revoke tokens where supported and preserve legally required or unresolved records under policy.

## Administration and support

Admin dashboards may show account identity email, user status, tier/plan, usage counters, connection health and safe operational state. They do not reveal Gmail credentials or mailbox bodies. Prompt content is private by default; any future support-review path must be permissioned, time-bounded, disclosed and audited.

Owner-only operations include root ownership, global hard ceilings, secret management, platform kill switch, admin permissions and public feature rollout.

## Existing product modules

Candidate, recruiter, verifier, payment, payout and auto-apply modules are not in the initial public release. Existing protected-field, consent, verification, financial and privacy invariants remain binding if those modules are touched. Hiding a route is not backend authorization.

## Legal and provider gates

Before public onboarding, obtain qualified review of applicable privacy, data-processing, email outreach/marketing, recipient rights, retention, cross-border transfer and platform liability in target jurisdictions. Review Google's OAuth/Gmail policies and the search/AI provider terms. The fact that email is sent via the user's account does not remove platform responsibilities.

This document is not legal advice or a compliance certification.