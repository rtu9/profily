# Agent and automation contract

The initial product capability is personalized outreach automation. Reuse the existing application AI port and AgentOrbit adapter. Do not introduce a generic autonomous multi-agent framework.

## Responsibility split

- Deterministic code owns identity, tenant authorization, provider configuration, quotas, schedules, evidence, suppression, deduplication, send permission, idempotency and persistence.
- Search adapters retrieve public evidence and return normalized sources.
- The model plans bounded research, evaluates semantic relevance and drafts individualized messages from authorized context.
- Gmail adapter sends only for the active user's authorized connection.
- Job/ledger layer records every step and outcome.

The model never receives OAuth tokens, direct DB access, unrestricted tools or authority to change tenant, plan, quota, suppression or send permission.

## User prompt

System policy and user Markdown are separate. Users customize objective, context, audience, proposition, constraints and tone. They cannot override authorization, privacy, compliance, evidence, cost or send safety. The default prompt is generic and contains no repository-owner personal data.

## Per-user processing

Each user is a bounded tenant-scoped job. A single global dispatcher claims due users in batches and queue workers process jobs. No per-user timers or long loops across all accounts.

Public search cache may be shared only where terms allow. User scoring, recipient choice and message generation stay private. All query/result bounds, model tokens, timeouts and concurrency are configurable.

## Pre-send gates

Verify active user, Gmail send authorization, automation enabled, per-user/global quota, relevant and evidenced recipient, deduplication, suppression/opt-out, safe message and durable send reservation. Failure records a visible reason. Ambiguous Gmail send becomes uncertain and is not blindly retried.

## AI provider

Profily currently uses an application-owned AI port and AgentOrbit adapter. Keep model/provider settings outside domain logic. Gemini may be the configured upstream model, but model names, token budgets and provider limits are never code constants. Verify production data-use terms before processing real customer context.
