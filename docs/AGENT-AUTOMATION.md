# Agent and browser automation contract

## Principle

Learn once where safe, execute deterministically many times. AI is a constrained planner/parser, not an unconstrained browser operator with database/mail access.

## Cycle pipeline

A synchronization cycle fetches currently active roles through the configured `JobFeedProvider` and creates a frozen role snapshot. The provider ID and base URL are required configuration; no source-level provider default or legacy fallback is allowed. Each role is canonicalized/deduplicated and its description is deterministically normalized into filters first: casing/punctuation/dash normalization, skill aliases, location/mode dictionaries, employment type, salary ranges, work authorization, education and year-of-experience ranges (for example `0-2` means minimum experience 0 and maximum 2 when context says years). Candidate YOE is calculated from non-overlapping employment intervals.

If deterministic extraction has low confidence for an allowed job-related field, AgentOrbit may propose structured filter values. The server validates each proposed field/value against the admin schema and protected-field policy. AI can never introduce a protected recruiter/matching filter.

A safe form-discovery run explores the application form without final irreversible submission and persists a versioned blueprint: page/navigation steps, deterministic profile-schema mappings, select/conditional branches, subjective questions and blockers. It must not submit a fake application. If complete non-submitting discovery is impossible, the first real authorized candidate attempt can learn+execute and persist what was observed.

Generic subjective answers are generated once per job/question for Free candidates. Premium personalized answers are generated from only relevant candidate profile context. If the Premium generation is throttled, defer; do not silently substitute generic text. Every generated answer is bounded in length and stored with prompt/template/model metadata sufficient to reproduce/audit without storing unnecessary model reasoning.

## Worker contract

Each queue item runs in an isolated Playwright context and has a hard 120-second default deadline. The worker loads a blueprint, injects deterministic fields, uses the assigned answer set, handles account login/create/reset only within the candidate's authorized portal credential context, submits once, records result and exits. No infinite loops or immediate retry storms.

The browser tool exposes explicit operations (navigate, inspect, fill, select, click, upload, screenshot, read visible text) with JSON/Zod schemas. If AI is invoked, it can request these operations but the executor checks URL/domain/portal scope and action policy before execution. Screenshots may be sent through AgentOrbit multimodal requests only when ambiguity requires it.

CAPTCHA and anti-bot bypass are not implemented in v1. Detection returns `blocked_captcha`. An admin feature flag exists only to make future work explicit; production code must still have no solver until a later approved milestone.

## Failure handling

Statuses distinguish transient network/provider rate limit, permanent form validation, portal changed/stale blueprint, CAPTCHA/policy blocked, candidate data missing, human/legal attestation required, duplicate already applied, and successful submit. Delayed retries are capped. Repeated correlated portal changes trip a circuit breaker. The worker advances instead of getting stuck on one candidate/job.

## AI gateway

AgentOrbit is the sole v1 AI gateway. It exposes an OpenAI-compatible `/api/v1/chat/completions` endpoint and supports multimodal image/file passthrough. `AGENTORBIT_BASE_URL` and `AGENTORBIT_API_KEY` are server/worker secrets. The integration is isolated behind the application's `AiCompletionPort`; no LiteLLM or user BYOK path exists in v1.
