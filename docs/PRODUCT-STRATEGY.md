# Product strategy and initial public launch

Status: current product direction  
Repository: Profily

## Product thesis

Profily remains the long-term product. The initial public release will not expose every capability already present in the repository. It will use **personalized outreach automation** as the narrow public entry point, then expand progressively after the first experience is safe, reliable and economical.

This is a launch-scope decision, not a repository split. Keep Profily as the product and reuse its working identity, database, AI, queue, deployment and administration foundations. Do not create another cold-mail repository or rewrite the platform around a new stack.

The public homepage should primarily explain the outreach service. Candidate marketplace, recruiter search, background verification, job-feed and job-application features are future modules, not initial public capabilities.

## Initial user experience

1. **Connect Gmail.** Google authenticates the user and grants the explicitly explained send permission. There is no separate password registration.
2. **Add context.** The user enters or edits personal/business context in Markdown or plain text.
3. **Edit instructions.** A generic prompt template contains placeholders the user can customize. Provide a live preview.
4. **Enable automation.** The user explicitly enables automation after reviewing the sender, prompt and limits.
5. **See activity.** The interface shows research, matching, drafting, Gmail acceptance, uncertain results and failures.
6. **Verify in Gmail.** Messages are sent through the user's own account. The user can inspect Gmail Sent directly.

The interface should not require a fixed profile schema for the first release. Context is user-owned free-form text with size/retention limits supplied by validated configuration.

## Public positioning versus internal architecture

### Public launch

Lead with relevant, individually tailored outreach from the user's own Gmail. Explain prompt control, preview, activity transparency, pause/disconnect and the ability to inspect Gmail Sent.

The product is not a bulk-email blaster, inbox scraper, spam-delivery tool or guaranteed-delivery service. The starter prompt may demonstrate founder/hiring outreach, but must not force job-hunting use cases.

### Internal product direction

The prompt/task model should be general enough to support legitimate outreach objectives later. Future expansion may include partnership/customer outreach, lead qualification, richer context/profile management, candidate/recruiter workflows, job discovery/application assistance and verification. These are not launch promises. Each requires independent security, cost, legal and product acceptance before exposure.

## Prompt architecture

Keep two independent layers:

1. **Platform policy/execution instructions** — controlled by the platform and not editable by ordinary users. It defines safety, privacy, evidence, tool permissions, tenant isolation, quotas, cost limits, deduplication and send authorization.
2. **User prompt/context** — editable Markdown describing objective, user background, audience, value proposition, constraints, tone, location/market and signature.

Suggested optional placeholders:

- {{USER_CONTEXT}}
- {{OBJECTIVE}}
- {{TARGET_AUDIENCE}}
- {{OFFER_OR_VALUE_PROPOSITION}}
- {{LOCATION_OR_MARKET}}
- {{CONSTRAINTS}}
- {{CUSTOM_INSTRUCTIONS}}
- {{SIGNATURE}}

The system renders placeholders from saved user data and warns about unresolved fields. Never inject repository-owner personal data into defaults. Treat prompt text as untrusted; enforce recipient/evidence/authorization/send rules outside the model.

## Initial Free policy

| Setting                                | Proposed initial owner-managed value |
| -------------------------------------- | -----------------------------------: |
| Research sessions per user per day     |                                    2 |
| Automated email sends per user per day |                                    3 |
| Public plans                           |                            Free only |
| Pricing, payments or Pro messaging     |                            Not shown |

A research session is one bounded task run for one user. An automated send is one outbound message submitted through that user's Gmail connection. A send accepted or uncertain consumes/reserves quota until safely reconciled. A failure proven to happen before dispatch may release its reservation.

These are starting policy values, not source-code constants, Gmail account quotas or guarantees of leads/sends. Owner settings can lower them or pause the platform based on cost, provider limits, abuse or health. All other limits—search calls, results, concurrency, tokens, timeouts and global spend—must be configured, not assumed here.

## Tiers and administration

Plan/tier controls entitlements. Role controls administrative authority.

The initial public plan is Free. Database-backed owner-created plan records can support future tiers without a closed Free/Pro enum in application code. No Pro UI, payment page, pricing, upsell or coming-soon copy is exposed now.

The Owner retains root/platform authority. Delegated Admins receive granular permissions. Admins may see users' email addresses, connection status, role/tier, usage and operational state where permitted. They cannot retrieve Gmail refresh tokens or read private mailbox content. Prompt/context remains private by default.

Audit all privileged changes to plans, quotas, roles, user suspension, global settings and feature rollout.

## Release gates

Do not publish outreach onboarding until Gmail OAuth verification, token security, tenant isolation, atomic quotas, send idempotency, abuse controls, privacy/retention and legal review are complete. The wider platform remains gated until explicitly approved.

## Visual and interaction standard

The product UI is minimal, structurally consistent, clean and professional. Reuse the established Course Platform visual language and DaisyUI component conventions without importing its product complexity. Keep the initial journey focused on connect, configure, preview, enable/pause and activity. The canonical stylesheet, six supported themes, shared layout patterns and physical visual acceptance are specified in [UI-DESIGN-SYSTEM.md](UI-DESIGN-SYSTEM.md).
