# Astra continuation prompt

> **HISTORICAL / SUPERSEDED — do not execute this prompt as current instructions.** It contains old Dodo-only and Azure SQL/Kysely decisions that conflict with current source and accepted decisions. Use `../AGENTS.md`, `START-HERE.md`, [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md), [ROADMAP.md](ROADMAP.md), and current issue #12 instead. Current source uses Razorpay/RazorpayX and PostgreSQL/Drizzle; Dodo is not implemented; Terraform still has an Azure SQL mismatch tracked by #23.

Continue this repository end to end. Treat the Markdown documents in `docs/` as the product, architecture, security, financial and deployment contract; where older notes conflict with newer handoff/payment/security decisions, prefer the newer explicit contract and update the conflicting document rather than silently implementing two behaviors.

## Non-negotiable repository contracts

- Keep all authored application/tooling source in TypeScript. Do not add tracked `.js`, `.mjs` or `.cjs` source/configuration files.
- Never place JavaScript bundles, `node_modules`, package archives, package-manager metadata or vendored dependencies under `apps/web/public/`.
- Preserve `apps/web/src/app/globals.css` byte-for-byte.
- Do not hard-code the product/project name, resource prefix, cookie prefix, queue names, Azure location, SQL admin login, repository name or deployment-specific identifiers. Use the documented configuration and deterministic derivation helpers. Architecture suffixes such as `-web`, `-db` and queue-purpose suffixes are acceptable derivatives of a configurable prefix.
- Keep internal workspace packages under the neutral `@app/*` scope.
- Use DaisyUI/Tailwind for UI; do not introduce another component/design system.
- Keep Next.js statically exportable. Runtime work belongs in Azure Functions or bounded asynchronous workers.
- Keep Dodo as the only payment platform. Do not add Razorpay, Stripe or a hidden/manual payment fallback.
- Keep AgentOrbit as the only AI gateway unless the owner explicitly changes that contract.
- CAPTCHA solving remains outside v1. Detect and stop safely.

## First priority: make the existing repository genuinely buildable

1. Install dependencies from the committed lockfile using Node 22 and npm 10+ with `npm ci`.
2. Resolve package/API drift without weakening types or security boundaries.
3. Preserve the committed lockfile and the existing `npm ci` CI/deploy contract; change it only if a real dependency change requires an intentional lockfile update.
4. Run and fix, in order where practical:
   - `npm run contract`
   - `npm run lint`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npm run test:e2e`
5. Do not claim any command succeeded unless you actually executed it.

## Database

The Prisma schema targets Azure SQL / SQL Server. Generate a real initial migration against a suitable development/shadow SQL Server, review the SQL, commit it, and verify `prisma migrate deploy`. Do not bypass the production migration guard with `prisma db push`.

Verify constraints around:

- single normalized Google identity owning only one platform role;
- candidate phone uniqueness when phone verification is enabled;
- immutable plan versions and historical prices;
- payment/refund/dispute idempotency;
- candidate-level BGV financial allocations and payout lines;
- immutable verification attestations and stale-on-source-change behavior;
- application idempotency/deduplication;
- portal blueprint versions/circuit breakers.

## Dodo billing and owner-created plans

Plans are runtime owner/admin data, not environment variables. Preserve arbitrary Dodo-supported billing periods using interval unit + count, one-time plans with optional finite access duration, enabled/disabled/coming-soon state, immutable versions and grandfathering.

Verify the complete lifecycle:

- create plan definition/version locally;
- synchronize the version to Dodo;
- do not retire the previous sellable version if replacement sync fails;
- checkout uses server-selected price/product/discount data rather than browser-supplied financial values;
- successful payment grants entitlement idempotently;
- subscription renewal/cancellation, refunds and disputes reconcile out-of-order webhooks safely;
- historical payments remain immutable/auditable.

Coupons are owner-created/versioned commercial records. Verify Dodo percentage basis points, validity windows, total/per-customer use limits, subscription-cycle limits, exact-product restrictions where used, and local audience/plan-family restrictions. Make concurrent redemption safe.

## BGV commission and Dodo Distribution

The commercial intent is two Dodo money movements:

1. The requester pays the full BGV quote to the platform owner's Dodo merchant account.
2. After a valid verification result, the verifier's base consideration becomes payable and is disbursed to that verifier through Dodo Distribution/provider payout capability.

The platform commission is the difference specified by the snapshotted quote policy. Approved and properly reasoned Rejected outcomes both represent completed verification work and can earn the verifier amount. SLA breach, consent withdrawal, fraud, cancellation, refund or dispute can place/keep the payable on hold according to the configured policy.

Do not invent a Dodo Distribution endpoint. The creator environment verified the product intent/marketing but did not obtain a public recipient/create-disbursement API contract. When the owner's Dodo account has Distribution access, use the exact supported SDK/API supplied by Dodo. Keep the existing Dodo-only provider adapter, recipient IDs, provider payout IDs, idempotency keys and processing state machine.

Before every external disbursement call, revalidate all candidate-level payout lines and all signed adjustments. Automatically include open negative adjustments for the verifier/currency so an administrator cannot selectively pay positive earnings while deferring chargebacks/refunds. If net payable is non-positive, carry the balance forward.

Test the implemented Dodo candidate-level BGV refund path in Dodo test mode. It uses `payments.retrieveLineItems(paymentId)` plus `refunds.create()` against the authoritative BGV line item, sends the candidate's snapshotted pre-tax amount with `tax_inclusive: false`, and correlates webhooks using refund metadata. Verify actual tax/refundable-amount behavior and the 30-day refund window. Add an operator reconciliation action for `submission_unknown` without blindly retrying an ambiguous financial POST.

Keep BGV customer-collection approval and Dodo Distribution provider-disbursement capability as independent owner capability gates. No alternate processor or off-platform payout fallback belongs in v1.

## BGV workflow and privacy

Verify end-to-end:

- request/quote expiration;
- candidate consent per ticket candidate;
- access only for the assigned verifier while the ticket grants it;
- claim-level evidence/results;
- mandatory reason for rejection/discrepancy/unable-to-verify states;
- valid completion -> payable or policy hold;
- SLA/deadline refund path;
- bulk tickets with mixed outcomes/refunds;
- ticket terminal state and access revocation;
- candidate source-field edits stale only related attestations while preserving historical verification records.

Never expose unrestricted candidate evidence or Gmail tokens to an agent/verifier outside the scoped authorization path.

## Automated application system

Preserve the external-feed + learn-once/execute-deterministically design:

- synchronize current jobs through the provider-neutral `JobFeedProvider` once per discovery cycle, with FreeHire as the default v1 provider;
- derive bounded market-query partitions from active candidate demand, cache normalized results, and preserve the last successful snapshot within the configured freshness window;
- keep the FreeHire base URL configurable so the same adapter can target the hosted API or a compatible self-hosted deployment;
- use FreeHire captured application-form metadata as a blueprint-learning input when available;
- normalize deterministic job filters first;
- match candidates using allowed non-protected fields;
- discover/version an application-destination/job application blueprint;
- map deterministic external form fields to profile schema keys;
- generate only genuinely subjective answers with AI;
- Free queue uses shared fairness policy and permitted generic content;
- paid/premium entitlements can use independent queue/concurrency and higher-quality model policy;
- one application attempt is one bounded Playwright process/job;
- dequeue the Azure Queue message in the worker; the Container Apps scaler does not provide the queue payload;
- delete only on success/terminal handling; delayed retry otherwise; dead-letter after bounded attempts;
- application-form drift invalidates/relearns blueprints;
- correlated application-destination failures trip circuit breakers;
- application submission is permanently idempotent;
- excluded employers/domains/roles are honored;
- CAPTCHA encounter -> `blocked_captcha` in v1.

AI must never fabricate work authorization, sponsorship, demographic/protected disclosures, signatures, acknowledgements, legal attestations or other user-asserted facts. Missing required assertions become `needs_human`/blocked rather than guessed.

## Gmail / Google

Verify the narrowest viable Gmail restricted scope, encrypted refresh-token storage, OAuth state/PKCE/session protections, revocation/account deletion and scoped mailbox broker behavior. Public release depends on the applicable Google restricted-scope verification/security requirements; do not weaken scope or expose raw credentials merely to simplify testing.

## Infrastructure/local emulation/deployment

Use the checked-in Nix flake and pinned `imxade/floci-nix` input with Floci-AZ. Do not reintroduce Docker Compose or a mutable `FLOCI_AZ_IMAGE` variable. The Nix-owned launcher must keep real Functions and managed SQL on the declared Floci network and fail closed when its Docker-compatible daemon socket is unavailable.

Run real Terraform validation:

- `terraform fmt -check -recursive infra/terraform`
- `terraform init -backend=false`
- `terraform validate`
- an authenticated Azure plan before real apply.

Exercise Floci-AZ only for services/provider behavior it actually supports. Document emulator gaps instead of changing the production architecture to fit the emulator.

Verify the Static Web Apps managed-Functions build/staging path for this npm-workspace monorepo, including private `@app/*` packages and checked-in Kysely types/migrations. If staging is needed, make it deterministic and generated at build time; do not commit generated JavaScript into source/public.

The authoritative production interface remains:

`npm run deploy:azure -- --environment production`

With `az` authenticated and documented bootstrap configuration provided, this command should validate prerequisites, quality gates, Terraform, migrations, provider-neutral OCI worker build/push, Container Apps Job configuration, SWA/API deployment and post-deploy smoke checks without requiring manual resource construction. Do not require a GitHub account or repository identifier. Fail safely and non-destructively.

## Testing additions to prioritize

Add/finish deterministic coverage for normalization, fuzzy/intention filters, derived years of experience, protected-field exclusion, ranking/fairness, duplicate applications, plan versioning, coupon concurrency, out-of-order Dodo webhooks, entitlement renewal/refund/dispute behavior, BGV commission snapshots, bulk partial refunds, payout adjustments/revalidation/idempotency, ticket access revocation, attestation invalidation, job-feed provider normalization/cache behavior and application-destination circuit breakers.

Use demo mode for E2E flows that should not require live Google/Dodo/Azure credentials. Then maintain a separate provider integration test checklist for sandbox/test accounts.

## Final handoff requirements

Before declaring the project complete, update `docs/HANDOFF.md` with exactly what was executed, command results, remaining external approvals, current Dodo Distribution API/account capability, Google verification status, job-feed/application-provider limitations, Floci-AZ limitations and deployment results.

Re-run the repository contract before packaging. The final archive must contain no local secrets, `node_modules`, build outputs, Terraform state, caches, reports or generated package artifacts. Include a manifest and SHA-256 checksum.

## Mandatory PDF-link evidence contract

Treat every candidate-supplied PDF link as untrusted input. A PDF-link profile field must not be accepted merely because the URL responds or has a `.pdf` suffix. The complete acceptance flow is **URL entered → server-side safe download → structural/readability validation → encryption/password check → rendered preview shown to the candidate → explicit candidate confirmation → field saved**.

Implementation requirements:

- HTTPS only. Validate the original URL and every redirect/DNS target against SSRF, localhost, private/link-local ranges, cloud metadata addresses, DNS rebinding, unsafe ports, non-HTTP schemes, excessive redirects, oversized bodies, and timeout/resource exhaustion.
- Use an actual bounded GET/stream. Do not trust filename extension or `HEAD` alone. Verify PDF magic/structure and parse it with a maintained library.
- Reject HTML/error bodies masquerading as PDFs, malformed/truncated files, zero-page/unrenderable files, and encrypted/password-protected PDFs in v1.
- Render the exact downloaded bytes to the candidate using a maintained browser-side PDF renderer (PDF.js or another maintained abstraction). Do not treat a remote `<iframe>`/link alone as preview validation. The candidate must be able to inspect/navigate all pages and explicitly confirm the document before saving the field.
- PDF bytes may be buffered/cached only transiently for validation/preview. The application source of truth remains the external URL. Persist integrity metadata including content hash, byte size, page count, validation timestamp/state, and enough metadata to detect content replacement.
- Revalidate before a BGV request is created and when its assigned verifier first opens the evidence. If content changes, disappears, becomes unreadable/encrypted, or differs from the confirmed content hash, mark the evidence stale and require candidate reconfirmation.
- Add deterministic tests for: valid multi-page PDF; non-PDF with `.pdf` suffix; malformed/truncated PDF; password/encrypted PDF; private-IP URL; redirect to private IP; redirect loop/overflow; timeout; oversized response; content hash change; preview/confirmation gating; and stale-link revalidation.

Do not weaken this to URL validation only. The purpose is to ensure candidates themselves see exactly what background verifiers/application workflows will receive.
