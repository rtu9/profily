# Job feed and application automation decision

**Decision date:** 12 September 2026  
**Status:** Architecture rationale. Normative product behavior is in `PRD.md`.

## Decision

The platform consumes active jobs through a provider-neutral `JobFeedProvider`. The default v1 provider is the hosted public FreeHire API. Normalized jobs are cached locally and application-cycle snapshots are built from that cache. `JOB_FEED_BASE_URL` makes the same FreeHire adapter compatible with the hosted service or a compatible self-hosted deployment.

Application automation uses Playwright as the production browser execution engine. Application-form learning produces versioned blueprints that are replayed deterministically. The learning layer remains replaceable so a browser-agent helper such as WebCMD can be evaluated later without changing the worker execution contract.

## Why FreeHire is the default

FreeHire currently publishes a keyless public HTTP API and reports roughly 3.3 million open postings across roughly 294,000 companies and 225 live sources. Its repository and pipeline are MIT-licensed and self-hostable. Jobs use public slugs, include original application URLs and normalized enrichment, and the API provides a captured application-form endpoint for a subset of postings.

The integration uses demand-derived query partitions rather than repeatedly mirroring the complete catalogue. FreeHire search supports a maximum page size of 100 and a 10,000-row deep-pagination window for a query, so broad market partitions are split deterministically when required. The local cache preserves last-successful results during temporary upstream failure.

## Continuity model

1. The domain depends only on the normalized `JobFeedProvider` contract.
2. FreeHire provider details remain inside the integration package.
3. The platform maintains a rolling normalized cache, provider-health state and last-successful cycle snapshot.
4. Temporary upstream outages continue from cached jobs within the configured freshness window.
5. `JOB_FEED_BASE_URL` can point the existing FreeHire adapter at a compatible self-hosted deployment.
6. A pinned FreeHire source revision can be retained for disaster recovery because the project is MIT-licensed and self-hostable.
7. Additional providers can implement `JobFeedProvider` while matching, queueing and browser automation remain unchanged.

## 40-factor evaluation summary

|   # | Decision factor             | Result                                                                                                                   |
| --: | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
|   1 | Live-job volume             | FreeHire is the strongest no-cost hosted candidate found, reporting ~3.3M open jobs.                                     |
|   2 | Company breadth             | FreeHire reports ~294k companies.                                                                                        |
|   3 | Source breadth              | FreeHire reports 225 live sources including many ATS families and direct career sites.                                   |
|   4 | Original application links  | FreeHire preserves source/application URLs needed by the application worker.                                             |
|   5 | Full descriptions           | `/agent/jobs/search` returns full descriptions.                                                                          |
|   6 | Structured enrichment       | Skills, seniority, employment type, salary, visa and experience signals reduce local parsing work.                       |
|   7 | Stable public identifiers   | Public slugs provide an upstream identity suitable for synchronization.                                                  |
|   8 | Deduplication               | FreeHire already normalizes and deduplicates syndicated/source copies.                                                   |
|   9 | Freshness                   | Active jobs are exposed separately from closed detail records and include timing metadata.                               |
|  10 | Closure support             | Closed postings are retained by detail lookup, enabling revalidation of known jobs.                                      |
|  11 | Application-form metadata   | FreeHire exposes captured ATS basics/questions for a subset of jobs.                                                     |
|  12 | Geographic breadth          | FreeHire includes country/region filtering and multiple global sources.                                                  |
|  13 | India relevance             | Country/region filters plus India-oriented collections/sources make it usable for the initial market.                    |
|  14 | Remote roles                | Work-mode filtering is first-class.                                                                                      |
|  15 | Non-tech expansion          | FreeHire is currently positioned around IT jobs, so the provider boundary preserves future broader feeds.                |
|  16 | Authentication burden       | Public job reads are keyless.                                                                                            |
|  17 | Zero-cost startup           | Hosted public reads have no published per-request price.                                                                 |
|  18 | Page throughput             | Search supports up to 100 jobs per page.                                                                                 |
|  19 | Deep pagination             | One filtered query is bounded to 10,000 rows, favoring deterministic market partitioning.                                |
|  20 | Query selectivity           | Search exposes skill, geography, mode, seniority, experience, visa, salary and other filters.                            |
|  21 | Hosted quota uncertainty    | Provider-health/backoff/cache controls absorb undocumented operational limits.                                           |
|  22 | Commercial continuity       | Provider-specific behavior is isolated from the product domain.                                                          |
|  23 | Open-source license         | FreeHire is MIT-licensed.                                                                                                |
|  24 | Self-hostability            | FreeHire documents Docker/local deployment and exposes the same API shape.                                               |
|  25 | Permanent-service failure   | The configured base URL can move the existing adapter to a self-hosted compatible instance.                              |
|  26 | Temporary-service failure   | Last-successful normalized cache continues within a configurable freshness window.                                       |
|  27 | Source-level failure        | Upstream source issues remain a feed/provider concern rather than a core-product connector concern.                      |
|  28 | Schema containment          | Zod parsing and internal normalization keep upstream schema changes at the integration boundary.                         |
|  29 | Provenance                  | Normalized records retain provider/source/upstream IDs and URLs.                                                         |
|  30 | Local-cache fit             | Search-by-market partitions creates a bounded rolling dataset tied to actual candidate demand.                           |
|  31 | JSearch comparison          | Broad real-time open-web coverage is useful, but the free tier is 200 requests/month.                                    |
|  32 | TheirStack comparison       | Excellent commercial breadth, but the free plan is 200 API credits/month and 125 browsable results per search.           |
|  33 | Adzuna comparison           | Useful API and 2,500 default monthly calls, but ongoing commercial aggregation may require a licence agreement.          |
|  34 | Jooble comparison           | Broad aggregator, but its free REST quota is 500 lifetime requests per country-specific key.                             |
|  35 | Himalayas comparison        | Excellent free/keyless API and cursor feed, but it is remote-job focused and pages at 20 records.                        |
|  36 | Jobicy/Remotive comparison  | Useful remote supplements; Jobicy is keyless, while Remotive requires attribution and serves delayed public jobs.        |
|  37 | The Muse/USAJOBS comparison | Useful specialist feeds; The Muse requires app registration and USAJOBS is limited to US federal roles.                  |
|  38 | Implementation complexity   | One `JobFeedProvider` plus cache is materially smaller than maintaining job-source crawlers.                             |
|  39 | Operational cost            | Hosted FreeHire avoids crawler/browser/proxy infrastructure during early growth.                                         |
|  40 | Failure-resilient fit       | Hosted FreeHire + local cache + configurable self-host fallback gives the best current cost/coverage/continuity balance. |

## Provider comparison

| Provider                | Free access useful for production bootstrap | Breadth                          | Original/apply link usefulness | Continuity characteristics      | Role in architecture                |
| ----------------------- | ------------------------------------------- | -------------------------------- | ------------------------------ | ------------------------------- | ----------------------------------- |
| FreeHire                | Yes; public keyless reads                   | Very high for IT/technical jobs  | Strong                         | MIT and self-hostable           | Default v1 provider                 |
| JSearch / OpenWeb Ninja | 200 requests/month                          | Broad open web / Google for Jobs | Strong                         | Proprietary hosted API          | Optional future provider/fallback   |
| TheirStack              | 200 API credits/month                       | Very high                        | Strong                         | Proprietary; paid scale         | Optional future provider            |
| Adzuna                  | 2,500 default calls/month                   | Broad by supported countries     | Strong                         | Commercial licence terms matter | Optional licensed provider          |
| Jooble                  | 500 lifetime calls/key                      | Broad by country                 | Useful                         | Country-specific keys           | Evaluation/limited use              |
| Himalayas               | Free, keyless                               | Remote-focused                   | Strong                         | Public JSON + OpenAPI           | Optional remote supplement          |
| Jobicy                  | Free, keyless                               | Remote-focused                   | Strong                         | Simple public feed              | Optional remote supplement          |
| Remotive                | Free public API                             | Remote-focused                   | Strong                         | 24h delayed; attribution terms  | Optional supplement under its terms |
| The Muse                | Registration required                       | Curated jobs/companies           | Strong                         | Hosted API                      | Optional specialist feed            |
| USAJOBS                 | API key                                     | US federal                       | Strong                         | Government API                  | Optional specialist feed            |

## Browser-automation decision

### Production execution: Playwright

Playwright remains the browser execution contract. It is TypeScript-native, container-friendly and already used by the project's E2E suite. Its locator model provides auto-waiting/retryable semantic targeting, and a single browser context can preserve cookies, CSRF state and navigation state for one bounded application attempt. Learned application blueprints therefore execute as explicit deterministic Playwright operations with minimal or zero model involvement.

### Learning layer

The application learner uses the project's typed JSON/Zod browser-tool protocol and can request inspection, screenshots, form summaries and bounded actions. FreeHire captured application-form metadata is used as a learning hint when available. The learner interface stays replaceable.

WebCMD is a strong future learner candidate because it combines live browser exploration with local learned memory and can run Playwright-style programs. Its published BU Bench reports fewer agent turns than browser-use overall. In the benchmark's InteractionTests category, however, WebCMD scored 90% while Playwright CLI and browser-use scored 95%. Because the benchmark is published by WebCMD itself and the project's steady-state workload is deterministic form replay, Playwright remains the production worker foundation.

Stagehand, Skyvern and browser-use remain possible learner alternatives behind the same learning interface. None needs to be part of the deterministic execution path for the v1 architecture.

## References reviewed

- FreeHire API: https://freehire.me/docs/api
- FreeHire source: https://github.com/strelov1/freehire
- JSearch: https://www.openwebninja.com/api/jsearch
- TheirStack plans: https://theirstack.com/en/docs/pricing/plans
- Adzuna API terms: https://developer.adzuna.com/docs/terms_of_service
- Jooble REST API: https://help.jooble.org/en/support/solutions/articles/60001448238
- Himalayas jobs API: https://himalayas.app/docs/remote-jobs-api
- Jobicy jobs API: https://jobicy.com/jobs-rss-feed
- Remotive public API: https://remotive.com/remote-jobs/api
- The Muse developers: https://www.themuse.com/developers
- USAJOBS API: https://developer.usajobs.gov/api-reference/
- WebCMD: https://github.com/agentrhq/webcmd
- WebCMD BU Bench: https://github.com/agentrhq/webcmd/blob/main/benchmarks/README.md
- Playwright locators: https://playwright.dev/docs/locators
- Stagehand: https://www.stagehand.dev/
- Skyvern: https://github.com/Skyvern-AI/skyvern
- browser-use: https://github.com/browser-use/browser-use
