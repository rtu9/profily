# Reference Markdown practices audit — 2026-09-29

## Scope and classification

The reference repository was inventoried at its current main branch. It contains **98 Markdown files**: **69 under `docs/`** (46 current documents and 23 archived `docs/history/2026-09-26/` documents) plus 29 root/rules/prompts/content/IDE Markdown files.

All 98 files were reviewed for headings, authority markers and reusable engineering requirements. Classification follows the reference repository's own `docs/START-HERE.md` and `AGENTS.md` rules:

- current root agent/rule documents and current non-history docs are potential engineering authority;
- `docs/history/**` is dated evidence/context, not an instruction source;
- `prompts/**` is proposal/handoff material, not proof of implementation;
- creator-course content, learning fixtures and IDE-specific READMEs are product-specific and are not copied into this hiring platform;
- where old and current files conflict, the current document and latest user direction win.

This audit ports practices, not course-platform features or old completion claims.

## Portable practices adopted

### Execution and evidence

- Keep one resumable checklist with pending/blocked/complete distinctions.
- Record evidence before checking an item complete. Evidence identifies commit/run/environment and the layer actually exercised.
- Commit coherent increments with implementation, focused tests and evidence together.
- Do not weaken a gate, fake a dependency, or present a mock/emulator as live-account proof.
- Keep external/manual gates separate from deterministic CI so missing credentials do not prevent independent engineering progress.

Implemented locally through `AGENTS.md`, `START-HERE.md`, the production completion plan and GitHub Actions.

### Configuration hygiene

- Do not hardcode tunable runtime policy merely because a convenient default exists.
- Build/deployment configuration may use validated environment values; mutable commercial/operational policy should live in owner/admin settings when practical.
- Validate types/ranges at read time.
- Do not freeze mutable settings at module import time.
- Protocol/security constants are the narrow exception.

### No fallback success

- Missing/failed dependencies remain visible failures; they are not empty data or fabricated success.
- Test doubles are test-only and cannot establish provider/cloud readiness.
- Existing validated state may remain usable after a failed later operation only when the versioning contract explicitly says so; that is not the same as substituting fake state.
- Unsupported capabilities fail explicitly rather than silently adding a different provider/service.

Application-specific wording is captured in `NO-FALLBACKS.md`, including the explicit CI-only authorization-fixture boundary.

### Payments and payouts

The reusable financial rules map directly to the user's current provider decision:

- Razorpay intake and RazorpayX payouts are independent application-owned ports.
- Azure SQL is durable platform accounting; providers are authoritative only for their external payment/payout facts.
- Preserve original provider/mode/external IDs and stable idempotency identities to support reconciliation and a later merchant-of-record switch.
- Verify webhooks from raw bytes, deduplicate deliveries, tolerate reordering and query provider state when an event is insufficient/stale.
- Never treat a browser redirect as payment success.
- Store money in integer minor units with explicit currency.
- Financial corrections/refunds/disputes/reversals preserve history instead of rewriting it away.
- Timeout after provider acceptance is an uncertain state; reconcile before retry.
- Automatic/manual payout overlap must not reserve/pay the same balance twice.
- Real provider sandbox/live evidence is a separate gate from adapter tests.

Course-specific creator/referral economics were not imported.

### Serverless/free-tier architecture

- Prefer static/CDN delivery and bounded HTTP work.
- Measure actual static output bytes/file counts rather than relying on guessed compression savings.
- Azure SQL free-offer/auto-pause behavior and Azure account eligibility require real subscription evidence.
- Long work must not be hidden inside a request timeout. In this repository, the latest user constraint is stricter than the reference implementation: production is SWA Free + Azure SQL only, so long-running browser auto-apply is feature-gated rather than moved to an added paid worker service.
- Emulator results never establish real Azure quotas, egress, billing or provider allowlisting.

### Security and privacy

- Re-authorize at API/data boundaries; UI visibility is not authorization.
- Keep secrets server-side/encrypted; normal reads return configured/masked status rather than plaintext.
- Do not log provider credentials, cookies, bank details, sensitive webhook bodies or database connection strings.
- Test cross-tenant/persona access explicitly where identifiers could be swapped.
- Preserve audit/replay/financial evidence across cleanup.
- Separate real account/device/legal acceptance from automated code acceptance.

### UX and accessibility

- Prioritize primary user work above secondary setup.
- Use consistent page widths, spacing, control sizes, labels/help/errors and status treatment.
- Placeholder text does not replace a label.
- Keep one clear primary action per section; financial/destructive actions show clear confirmation/in-flight state.
- Loading, error, success and genuinely empty states are distinct; status is not communicated by color alone.
- Mobile layouts must not squeeze long fields/tables into unreadable columns.
- Keyboard, focus, semantic heading/landmark structure and accessible names are acceptance requirements.
- UI tests should assert user-observable behavior and durable effects rather than incidental classes/layout.

## Reference material intentionally not ported

The following were reviewed but remain reference-product-specific: course authoring/release flows, Code-OSS/TryNix/QEMU-Wasm, quizzes/classrooms/LTI, creator Git repositories, course entitlement/pricing/referral rules, learning-content fixtures, Nix environment publication, course marketplace health and pitch-story copy.

Historical branch names, old deployment URLs, old account claims, prior test counts and old “complete” checkmarks were not copied as evidence.

## Direct conflicts resolved for this repository

- Reference historical/runtime guidance about queues/background workers does not override the user's **SWA Free + Azure SQL only** production constraint.
- Reference payment design is reused at the boundary level, but this repository pays background verifiers rather than course creators.
- Reference no-runtime-demo policy is adapted: this repository has no client-side demo mode; authorized Better Auth sessions and schema seed data exist only in explicit CI/test paths and can never be a production fallback.
- AgentOrbit remains the sole AI gateway; the application uses Vercel AI SDK client abstractions. LiteLLM wording from the AgentOrbit provider repository is not imported into this application.
