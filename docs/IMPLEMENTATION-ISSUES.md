# Ordered Profily implementation issues

The execution authority is [issue #12](https://github.com/imxade/profily/issues/12). Complete the milestone issues in numeric/dependency order. Each issue is a standalone milestone-sized delivery with its own scope, prerequisites, automated acceptance, CI-only synthetic-data requirements, real-account physical browser journey, evidence receipt and closure gate.

| Order | Milestone | Issue                                                                                        | Outcome                                                                                                                   |
| ----: | --------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
|     0 | M0/8      | [#13 — validation foundation](https://github.com/imxade/profily/issues/13)                   | CI-only synthetic fixtures/fake providers, Docker/Floci parity and real-account browser evidence harness                  |
|     1 | M1/8      | [#14 — outreach-first public surface](https://github.com/imxade/profily/issues/14)           | Homepage/navigation alignment and server-side protection of deferred product modules                                      |
|     2 | M2/8      | [#15 — Google identity and Gmail authorization](https://github.com/imxade/profily/issues/15) | Google subject identity, secure sessions, per-user encrypted send-only Gmail connection                                   |
|     3 | M3/8      | [#16 — prompt/context and controls](https://github.com/imxade/profily/issues/16)             | Generic Markdown editor, safe preview, versions, timezone, explicit automation controls                                   |
|     4 | M4/8      | [#17 — research and draft generation](https://github.com/imxade/profily/issues/17)           | Bounded search, source-backed contact evidence, deterministic validation and individualized drafts                        |
|     5 | M5/8      | [#18 — durable sending](https://github.com/imxade/profily/issues/18)                         | Transactional quota reservation, send ledger, idempotency and Gmail send-only dispatch                                    |
|     6 | M6/8      | [#19 — scheduled multi-tenant automation](https://github.com/imxade/profily/issues/19)       | One global dispatcher, bounded queue workers, leases, fairness and Admin/Owner operations                                 |
|     7 | M7/8      | [#20 — public beta release gate](https://github.com/imxade/profily/issues/20)                | Exact production provenance, real integration/browser acceptance, external provider/legal/Azure checks and human GO/NO-GO |

## Current cross-cutting open gates (2026-11-04)

The previous issue closures/receipts remain historical evidence for their recorded revisions. Current-main reconciliation reopened these issues:

- [#12 — release command center](https://github.com/imxade/profily/issues/12): open until reopened gates and a current release decision are reconciled.
- [#13 — M0 Docker/Floci validation foundation](https://github.com/imxade/profily/issues/13): open because active documentation still contains Nix/old SQL Server guidance and the current Compose file only starts infrastructure dependencies, not the application itself.
- [#20 — M7 exact-candidate release acceptance](https://github.com/imxade/profily/issues/20): open until current source, infrastructure, database and deployed production candidate are aligned and revalidated.
- [#23 — PostgreSQL/Supabase/Drizzle](https://github.com/imxade/profily/issues/23): open. The app and local Compose use PostgreSQL/Drizzle, while Terraform still provisions Azure SQL and emits SQL Server connection settings.
- [#22 — Dodo integration](https://github.com/imxade/profily/issues/22): open and separate. Dodo is not in current runtime; current source uses Razorpay/RazorpayX. Dodo TEST/LIVE requirements are future work and do not count as current app functionality.
- [#24 — adaptive profile gap collection](https://github.com/imxade/profily/issues/24): deferred product capability, outside the outreach-first release gate.

See [CURRENT-STATE-2026-11-04.md](CURRENT-STATE-2026-11-04.md) for the evidence snapshot, Dodo India minimums, API route/port clarification and the exact database mismatch. Do not close #20 or #12 from a build/CI-only pass; re-run the actual deployed acceptance after the blockers are resolved.

## Execution rules

- A later milestone does not start while its predecessor has unresolved blocking acceptance items.
- Synthetic accounts, seeded/dummy records, disposable dummy databases and fake providers are CI-only. Local/manual physical validation uses real operator-owned/authorized accounts and actual provider integrations; production acceptance uses the actual production deployment and real persisted data. Floci/CI is not live Azure or provider proof.
- Every affected UI journey receives a physical/visible Chrome or Chromium pass against a production-built artifact. Headless tests are supplemental.
- Fake search/AI/Gmail adapters are test-only and impossible to enable in production. Never send cold outreach during tests.
- Attach source/build/deployment SHA, environment class, database/migration identity, account class/authorization basis, browser/version, exact steps, HTTP/network/console results, screenshots/trace and persisted-state assertions. Include synthetic account/database identifiers only in CI evidence; local/manual and production receipts must identify real authorized accounts without exposing credentials.
- Close an issue only after its own acceptance checklist and evidence receipt pass. Do not bulk-close all milestones based on a later umbrella smoke test.

## Reference implementation

Use [imxade/mailer](https://github.com/imxade/mailer) for concrete patterns in Gmail operations, research stages, strict schemas, recipient evidence, safe public URL fetching, send-state modeling and offline tests. The source mapping and non-copy rules are in [OUTREACH-AUTOMATION.md](OUTREACH-AUTOMATION.md#implementation-reference-agentorbit-mailer). Profily's ADR and security contracts win whenever Mailer differs.

## Superseded release tracker

[Issue #11](https://github.com/imxade/profily/issues/11) was closed as superseded/not planned, with a comment directing contributors to #12. Its older hiring/payment release checklist remains historical context. Existing business/legal issues #1–#10 were not closed or reclassified by that action.

## GitHub milestone metadata limitation

The available GitHub write integration supports creating issues and assigning an existing milestone, but does not expose a create-milestone operation. Therefore M0–M7 are represented as full, ordered milestone-sized issues with explicit phase tags and acceptance gates; the GitHub Milestones metadata objects themselves still require creation in the repository UI/API if a visual Milestones board is required.

## Shared UI system

All milestone UI work follows [UI-DESIGN-SYSTEM.md](UI-DESIGN-SYSTEM.md). Profily's global CSS is byte-for-byte synchronized with Course Platform's canonical globals.css and guarded by `scripts/verify-repo-contract.ts`. Test the six DaisyUI themes on physical browser journeys, not only the default theme.

## Mandatory cross-cutting corrections (supersede older issue wording)

- Better Auth is the sole auth/session authority; Google sign-in maps the verified stable `sub`. The operator's signed-in browser Google account is used for authorized Google Cloud Console and provider-console setup. Gmail send consent is separate.
- No fallback of any kind is allowed in deployable code or runtime. See [NO-FALLBACKS.md](NO-FALLBACKS.md).
- Synthetic/dummy data, dummy accounts/databases and fake providers are CI-only. Local/manual and production validation use real authorized accounts and real integrations. Production acceptance runs against the actual production deployment, with explicit authorization for mutations.
- Vite+ replaces Biome and overlapping JS/TS tooling where its capabilities are proven. See [VITE-PLUS-TOOLCHAIN.md](VITE-PLUS-TOOLCHAIN.md).

## Post-M7 usage education and showcase asset

| Issue                                                                        | Deliverable                                                                                                                                                                                                                     | Dependency                                                                                |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [#21 — Profily tutorial videos](https://github.com/imxade/profily/issues/21) | Two professional browser-recorded videos: focused cold-email/outreach quickstart and general Profily app walkthrough, with synchronized subtitles/WebVTT, real Gmail Sent inspection, source artifacts and full human visual QA | Record against the actual production release after #20 is accepted; no mock/demo fallback |

Use [Course Platform #46](https://github.com/imxade/course-platform/issues/46) as the process reference for a maintainable script/shot-list/manifest/capture/subtitle/composition/QA pipeline. Profily's real-account, Gmail consent, no-fallback and CI-only synthetic-data rules always override the reference project's data/capture setup.
