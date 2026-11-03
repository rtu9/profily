# Ordered Profily implementation issues

The execution authority is [issue #12](https://github.com/imxade/profily/issues/12). Complete the milestone issues in numeric/dependency order. Each issue is a standalone milestone-sized delivery with its own scope, prerequisites, automated acceptance, dummy DB/account requirements, physical browser journey, evidence receipt and closure gate.

| Order | Milestone | Issue                                                                                        | Outcome                                                                                                                   |
| ----: | --------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
|     0 | M0/8      | [#13 — validation foundation](https://github.com/imxade/profily/issues/13)                   | Disposable dummy DB/accounts, test-only provider adapters and visible physical browser evidence harness                   |
|     1 | M1/8      | [#14 — outreach-first public surface](https://github.com/imxade/profily/issues/14)           | Homepage/navigation alignment and server-side protection of deferred product modules                                      |
|     2 | M2/8      | [#15 — Google identity and Gmail authorization](https://github.com/imxade/profily/issues/15) | Google subject identity, secure sessions, per-user encrypted send-only Gmail connection                                   |
|     3 | M3/8      | [#16 — prompt/context and controls](https://github.com/imxade/profily/issues/16)             | Generic Markdown editor, safe preview, versions, timezone, explicit automation controls                                   |
|     4 | M4/8      | [#17 — research and draft generation](https://github.com/imxade/profily/issues/17)           | Bounded search, source-backed contact evidence, deterministic validation and individualized drafts                        |
|     5 | M5/8      | [#18 — durable sending](https://github.com/imxade/profily/issues/18)                         | Transactional quota reservation, send ledger, idempotency and Gmail send-only dispatch                                    |
|     6 | M6/8      | [#19 — scheduled multi-tenant automation](https://github.com/imxade/profily/issues/19)       | One global dispatcher, bounded queue workers, leases, fairness and Admin/Owner operations                                 |
|     7 | M7/8      | [#20 — public beta release gate](https://github.com/imxade/profily/issues/20)                | Exact production provenance, real integration/browser acceptance, external provider/legal/Azure checks and human GO/NO-GO |

## Execution rules

- A later milestone does not start while its predecessor has unresolved blocking acceptance items.
- Synthetic accounts, dummy databases and fake providers are CI-only. Local/manual and deployed validation use real authorized accounts and integrations; production acceptance is against the actual production deployment. Floci/CI is not live Azure or provider proof.
- Every affected UI journey receives a physical/visible Chrome or Chromium pass against a production-built artifact. Headless tests are supplemental.
- Fake search/AI/Gmail adapters are test-only and impossible to enable in production. Never send cold outreach during tests.
- Attach source/build/deployment SHA, dummy DB/migration version, synthetic test-account identifiers, browser/version, exact steps, HTTP/network/console results, screenshots/trace and persisted-state assertions.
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
