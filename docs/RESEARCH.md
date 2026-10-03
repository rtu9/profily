# Research notes

> Historical research snapshot. Provider and cloud decisions in this file do not override current source, ADRs, or handoff evidence.

Reviewed 10 September 2026. Re-check these sources before launch because provider policies and cloud allowances change.

| Area | Source | Product learning |
| --- | --- | --- |
| Recruiter search | https://www.linkedin.com/help/recruiter/answer/a596630 | Standardized explicit/implicit skills, synonyms and evidence/context improve recall. |
| Recruiter AI search | https://www.linkedin.com/help/recruiter/answer/a1676640 | Natural-language requirements can be translated into explicit filters; the platform keeps deterministic filters authoritative. |
| Portable verification | https://checkr.com/resources/articles/checkr-launches-profiles | Candidate-controlled, reusable verification reduces repeated screening; claim freshness must remain visible. |
| Auto-apply market | https://blog.loopcv.pro/loopcv-alternatives/ | Auto-apply, autofill and tracking are distinct jobs-to-be-done; portal coverage and quality controls matter. |
| Auto-apply limitations | https://jobsapply.online/blog/myjobb-vs-lazyapply-loopcv-sonara | Portal coverage, caps, duplicate skipping and job-specific answers are recurring differentiators/risks. Vendor-authored source; treat claims cautiously. |
| Recruiting scams | https://www.marketwatch.com/story/fake-job-recruiters-are-getting-smarter-about-scamming-job-seekers-ai-is-making-it-even-worse-7cbc4cac | Recruiter identity/org checks, reporting and outreach limits are safety requirements. |
| Dodo merchant acceptance | https://docs.dodopayments.com/miscellaneous/merchant-acceptance | SaaS supported; hiring/outreach may be reviewed; anti-terms and multi-vendor/pass-through models are restricted/unsupported. |
| Dodo webhooks | https://docs.dodopayments.com/developer-resources/webhooks | Verify signatures, dedupe by webhook-id and tolerate out-of-order delivery. |
| Gmail scopes | https://developers.google.com/workspace/gmail/api/auth/scopes | `gmail.modify` supports read/compose/send without permanent deletion but is restricted. |
| Google verification | https://support.google.com/cloud/answer/13464321 | Restricted scopes require minimum-scope justification and a security assessment. |
| Azure SWA Next.js | https://learn.microsoft.com/azure/static-web-apps/nextjs | Static export is the Free-tier-friendly predictable deployment; hybrid remains a different/preview path. |
| Azure SWA API runtimes | https://learn.microsoft.com/azure/static-web-apps/configuration | Managed API supports Node 22; repository pins Node 22 for one runtime baseline. |
| Azure Functions | https://learn.microsoft.com/azure/azure-functions/functions-versions | Functions v4 supports Node 22/24; SWA managed API currently constrains us to 22. |
| Floci-AZ | https://github.com/floci-io/floci-az | Local Azure emulator supports Storage, Functions, SQL and Container Apps with Docker-backed fidelity where needed. |
| PGlite | https://pglite.dev/ | Browser WASM Postgres enables an auth-free SQL-backed demo adapter without a separate demo service. |
| Prisma SQL Server | https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/sql-server | Maintained TypeScript ORM path for Azure SQL / SQL Server. |
| AgentOrbit | https://agentorbit-jade.vercel.app/ | OpenAI-compatible `/api/v1`, multimodal passthrough, serverless failover; use as sole v1 AI gateway. |

## Known research caveats

Several auto-apply comparison pages are written by vendors and are used only to identify recurring product patterns, not to accept comparative claims as objective facts. Cloud "free" allowances and third-party acceptance policies must be rechecked immediately before production launch. the platform must seek legal/privacy/employment-screening advice for each launch jurisdiction; this repository implements technical boundaries but is not a legal opinion.

## Dodo verifier-disbursement research — 10 September 2026

| Source | Verified conclusion |
| --- | --- |
| https://dodopayments.com/distribution | Dodo markets worldwide payouts to partners, creators, and vendors, including batch payouts, multi-currency transfers, and compliance handling; this is the intended BGV second-leg product. |
| https://docs.dodopayments.com/features/payouts/payout-structure | Public payout API documentation describes settlement to the merchant/business account, with documented payout lifecycle states. |
| https://docs.dodopayments.com/changelog/v1.109.0 | Payout Accounts adds multiple bank accounts/currency routing for one verified business; it does not document arbitrary third-party vendor transfers. |
| https://github.com/dodopayments/dodopayments-typescript | Official SDK exposes payout read/breakup and payout webhook surfaces but currently no documented third-party recipient/disbursement create API. The SDK can call undocumented paths, but this repository must not guess one. |
| https://docs.dodopayments.com/miscellaneous/merchant-acceptance | The exact BGV collection/commission model requires explicit Dodo acceptance; technical routing does not override merchant policy. |

The target product still remains Dodo-only: customer collection via Dodo and, once Dodo supplies/approves a supported interface, verifier disbursement via Dodo as a second transaction. See `docs/DODO-BGV-DISBURSEMENT.md`.
