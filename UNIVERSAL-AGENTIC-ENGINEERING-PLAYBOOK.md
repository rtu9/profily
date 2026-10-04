**#** **Universal Agentic Engineering Playbook**

**###** **The Standard Operating Contract for Autonomous AI & Human Engineering Teams**

*\*Version 2.0 · Universal Specification · Zero-Fallback Production Architecture\**



**---**



**##** **1. Executive Summary & Core Philosophy: Radical Transparency**



Building software with autonomous AI agents demands an uncompromising standard of truth. When autonomous agents attempt to satisfy user instructions by introducing soft fallbacks, placeholder mocks, or graceful dummy data, they obscure critical architectural flaws until catastrophic failure occurs in production.



This playbook provides a **\*\*universal, project-agnostic engineering standard\*\*** designed for any modern web application, cloud service, or microservice architecture.



\`\`\`

┌────────────────────────────────────────────────────────────────────────┐

│                      THE RADICAL TRANSPARENCY AXIOM                    │

├────────────────────────────────────────────────────────────────────────┤

│  1. Fail Visibly or Succeed Honestly (No silent catch, no mock data)   │

│  2. Zero Runtime Dummy Data (Synthetic fixtures are test-only)         │

│  3. Zero Hardcoded Configuration (Dynamic env resolution & validation) │

│  4. Production-Identical Verification (Verify on live deployed URLs)   │

│  5. Lean Safety & Anti-Overengineering (Strict YAGNI, eliminate bloat) │

│  6. Token-Efficient Agentic Synergy (One-shot piped audits, no loops)  │

└────────────────────────────────────────────────────────────────────────┘

\`\`\`



**###** **The Fundamental Axioms**



1\. **\*\*Fail Visibly or Succeed Honestly\*\***: If an upstream database, payment gateway, authentication provider, or environment configuration fails, throw a transparent, sanitized error. Never fabricate default success or fallback records.

2\. **\*\*Zero Runtime Dummy Data\*\***: Synthetic fixtures exist solely in automated unit and integration tests. Never inject placeholder accounts, mock products, fake catalog items, or simulated transactions into runtime application paths.

3\. **\*\*No Hardcoded Configuration\*\***: Project identifiers, resource limits, API timeouts, cloud endpoints, and secrets must originate strictly from environment variables or administrative settings tables.

4\. **\*\*Instant Dead-Code Elimination\*\***: Obsolete prototypes, superseded adapters, dead routes, and replaced mocks must be eradicated immediately in the same commit to keep the codebase clean, lean, and auditable.

5\. **\*\*Direct-in-Production Verification\*\***: Localhost does not prove production readiness. Real authenticated browser agents must inspect deployed systems end-to-end against live CDNs, reverse proxies, and third-party OAuth providers.



**---**



**##** **2. The Zero-Fallback Contract (Radical Transparency)**



**###** **2.1 The Anti-Pattern Catalog**



Traditional web development often encourages developers to "gracefully degrade" by substituting mock data, cached dummy items, or fallback success states when a database, API connector, or auth provider fails. **\*\*In agentic development, this is fatal.\*\***



\| Anti-Pattern | Fatal Flaw | Required Behavior |

\| :--- | :--- | :--- |

\| **\*\*Silent Catch Default\*\***\<br>\`try { ... } catch { return []; }\` | Converts database connection drops or SQL syntax errors into valid empty arrays, masking outages. | Re-throw raw or mapped errors with appropriate HTTP status (\`500\` or \`503\`). |

\| **\*\*Hardcoded Persona Switcher\*\*** | Bypasses real identity providers and session encryption, leaving auth untested. | Rely strictly on authenticated identity providers (OAuth2, OIDC, WebAuthn). |

\| **\*\*Fallback Payment Success\*\*** | Fabricates transactions or grants entitlement when billing gateway times out. | Record payment as \`PENDING\` or \`FAILED\`; abort entitlement provisioning until webhook verification. |

\| **\*\*Placeholder UI Mock Data\*\*** | Masks API route failures with static UI text ("Demo Item", "Sample User"). | Render dedicated, accessible error cards displaying sanitized failure details and a retry trigger. |

\| **\*\*Catch-and-Swallow Writes\*\*** | Claims an update succeeded when the database write was rejected or rolled back. | Enforce atomic transactions; return non-2xx status on rollback or failure. |

\| **\*\*Fake Health Check\*\***\<br>\`app.get('/health', () => 200)\` | Reports system healthy even when database and storage connections are severed. | Inspect real connection pools and query responsiveness before returning \`200 OK\`. |



**###** **2.2 Distinguishing Legitimate Empty States from Dependency Failures**



Agents must never confuse a legitimate empty state with an infrastructure failure:



\- **\*\*Legitimate Empty State (Success / 200)\*\***:

&#x20; \- A database query executed successfully and found zero matching rows.

&#x20; \- A newly registered user has zero created projects, orders, or notifications.

&#x20; \- A search query returned zero matching results.

&#x20; \- An optional field (e.g. \`bio\`, \`secondaryPhone\`) is \`null\` or \`undefined\`.

\- **\*\*Dependency Failure (Error / 5xx)\*\***:

&#x20; \- The database connection timed out, rejected credentials, or failed during network transit.

&#x20; \- The SQL query failed due to a syntax error, table lock, or schema mismatch.

&#x20; \- An upstream API returned a 4xx or 5xx response.

&#x20; \- A mandatory environment configuration is missing.



**\*\*Rule\*\***: A successful empty query is an empty state; a failed query is an error.



**###** **2.3 Sanitized Error Exposure & Secret Scrubbing**



Raw system errors provide developers and operators with immediate actionable diagnosis. However, system messages must be dynamically scrubbed of credential leaks before egress:



\`\`\`typescript

*/\*\**

*&#x20;\* Dynamically sanitizes sensitive tokens, passwords, and connection strings*

*&#x20;\* from error messages before sending to client or logging.*

*&#x20;\*/*

export function sanitizeErrorMessage(message: string): string {

*return* message

&#x20;   .replace(/(?:password|secret|key|pat|token)=['"][^'"]+['"]/gi, "$1=[REDACTED]")

&#x20;   .replace(/(?:Bearer\s+)[A-Za-z0-9\\-.\_\~+/]+=\*/gi, "Bearer [REDACTED]")

&#x20;   .replace(/(?:Server=[^;]+;Port=\d+;Database=[^;]+;User Id=)[^;]+(;Password=)[^;]+/gi, "Server=[REDACTED]$1[REDACTED]")

&#x20;   .replace(/(?:postgres(?:ql)?:\\/\\/[^:]+:)[^@]+(@)/gi, "postgres\://[REDACTED]:[REDACTED]$1")

&#x20;   .replace(/ghp\_[A-Za-z0-9]{36}/g, "ghp\_[REDACTED]")

&#x20;   .replace(/sk_live\_[A-Za-z0-9]{24,}/g, "sk_live\_[REDACTED]");

}



*/\*\**

*&#x20;\* Universal HTTP error handler ensuring non-success status code and sanitized payload.*

*&#x20;\*/*

export function handleRouteError(error: unknown): Response {

*const* rawMessage = error instanceof Error ? error.message : String(error);

*const* safeMessage = sanitizeErrorMessage(rawMessage);

*return* Response.json(

&#x20;   {&#x20;

&#x20;     error: safeMessage,&#x20;

&#x20;     code: "DEPENDENCY_ERROR",&#x20;

&#x20;     timestamp: new Date().toISOString()&#x20;

&#x20;   },

&#x20;   { status: 503 }

&#x20; );

}

\`\`\`



**---**



**##** **3. High-Traffic, Low-Cost Serverless & Event-Driven Architecture**



To achieve enterprise-grade scale with near-zero baseline operating expenditure, adopt the **\*\*Serverless Document & Event Pattern\*\***:



\`\`\`

&#x20;              ┌────────────────────────────────────────────────────────┐

&#x20;              │              Global Edge / CDN / Reverse Proxy         │

&#x20;              └───────────────────────────┬────────────────────────────┘

&#x20;                                          │

&#x20;                       ┌──────────────────┴──────────────────┐

&#x20;                       ▼                                     ▼

&#x20;              ┌─────────────────┐                   ┌─────────────────┐

&#x20;              │ Static Web Apps │                   │  Edge Handlers  │

&#x20;              │ (Next.js / SSR) │                   │  (Auth & Cache) │

&#x20;              └────────┬────────┘                   └────────┬────────┘

&#x20;                       │                                     │

&#x20;                       │ HTTP / JSON API (≤ 10s-15s bounds)  │

&#x20;                       ▼                                     ▼

&#x20;              ┌────────────────────────────────────────────────────────┐

&#x20;              │            Serverless Event & Job Execution            │

&#x20;              │        (Stateless Functions / Reactive Webhooks)       │

&#x20;              └────────┬─────────────────────────────────────┬─────────┘

&#x20;                       │                                     │

&#x20;          Optimistic Concurrency (OCC)              Storage & Blobs

&#x20;                       │                                     │

&#x20;                       ▼                                     ▼

&#x20;              ┌─────────────────┐                   ┌─────────────────┐

&#x20;              │ Serverless SQL  │                   │ Object Storage  │

&#x20;              │ (Auto-pausing)  │                   │ (Private Blobs) │

&#x20;              └─────────────────┘                   └─────────────────┘

\`\`\`



**###** **3.1 Architectural Principles:**



1\. **\*\*Zero-Baseline Serverless Compute\*\***:

&#x20;  \- Utilize platforms with generous free allowances (e.g., Azure Static Web Apps, AWS Lambda, Cloudflare Workers).

&#x20;  \- Use serverless databases with auto-pause capabilities (e.g., Azure SQL Serverless, AWS Aurora Serverless v2, Neon Postgres) to incur zero cost during idle periods.

2\. **\*\*Serverless Connection Pool Optimization\*\***:

&#x20;  \- Configure connection pool minimum size to zero (\`min: 0\`). When traffic drops to zero, all open connections drain and close, allowing the database engine to enter low-power sleep mode.

&#x20;  \- Set connection acquisition timeouts to 30 seconds (\`acquireTimeoutMillis: 30000\`) so serverless database resume latencies (typically 5–15s on cold starts) do not trigger artificial 500 errors.

3\. **\*\*Optimistic Concurrency Control (OCC)\*\***:

&#x20;  \- Avoid database-level distributed table locks across user sessions.

&#x20;  \- Use atomic revision checks on document mutations:

&#x20;    \`\`\`sql

&#x20;    UPDATE platform_document&#x20;

&#x20;    SET payload = @payload, revision = revision + 1, updated_at = GETUTCDATE()

&#x20;    WHERE tenant_id = @tenant_id AND entity_id = @entity_id AND revision = @expected_revision;

&#x20;    \`\`\`

&#x20;  \- If zero rows are updated, reject with \`409 Conflict: Resource was modified by another process. Please reload.\`

4\. **\*\*Immediate Ingress Webhook Acknowledgment & The Outbox Pattern\*\***:

&#x20;  \- Serverless functions have execution timeout ceilings (typically 10s to 60s).

&#x20;  \- Long-running syncs (Git repository clones, large media encodings, AI completions) must be offloaded to asynchronous background jobs or event queues.

&#x20;  \- Ingress webhooks (e.g. Stripe, GitHub, Postmark) must acknowledge immediately with \`200 OK\` after persisting the raw event to an idempotent audit table, then process reconciliation asynchronously.

5\. **\*\*Idempotency by Design\*\***:

&#x20;  \- Every state-altering endpoint must be idempotent.

&#x20;  \- Store incoming event IDs (\`eventId\`, \`paymentIntentId\`, \`webhookDeliveryId\`).

&#x20;  \- If an event is re-delivered, skip re-execution and return the recorded outcome.



**---**



**##** **4. Configuration Hygiene & Dynamic Runtime Resolution**



Hardcoded configuration values create fragile codebases that break during deployment across environments (dev, preview, staging, production).



**###** **4.1 Configuration Segregation Rules:**



\- **\*\*Build-Time Constants\*\***: Read from environment variables with sensible defaults:

&#x20; \`\`\`typescript

&#x20; export *const* STATIC_BUDGET_BYTES = Number(process.env.STATIC_BUDGET_BYTES ?? 150_000_000);

&#x20; export *const* DEFAULT_TIMEOUT_MS = Number(process.env.DEFAULT_TIMEOUT_MS ?? 15_000);

&#x20; \`\`\`

\- **\*\*Runtime-Tunable Settings\*\***: Plumb through configuration objects (e.g., a \`settings\` payload or database configuration table) so operators can adjust quotas, rate limits, and pricing without recompiling or redeploying code.

\- **\*\*No Module-Init Caching\*\***: Do not freeze mutable settings at import time. Read dynamic settings on request or use timed cache invalidation.

\- **\*\*Dynamic Origin Resolution\*\***: Never hardcode domains (\`https\://example.com\` or \`http\://localhost:3000\`). Infer the origin dynamically from host headers or explicit canonical environment variables (\`BASE_URL\` or \`APP_ORIGIN\`).

\- **\*\*Client vs. Server Secret Isolation\*\***: Secrets (\`DATABASE_URL\`, \`API_SECRET_KEY\`, \`WEBHOOK_SIGNING_KEY\`) must never be bundled into client-side JavaScript. Only explicitly prefixed variables (e.g. \`NEXT_PUBLIC\_\` or \`VITE\_\`) may be exposed to the browser.



**###** **4.2 Boot-Time Environment Validation**



Applications must validate all mandatory configuration keys during boot:



\`\`\`typescript

*const* REQUIRED_ENV = [

&#x20; "DATABASE_URL",

&#x20; "APP_SECRET",

&#x20; "BASE_URL",

&#x20; "AUTH_CLIENT_ID",

&#x20; "AUTH_CLIENT_SECRET"

] as *const*;



export function validateEnvironment(): void {

*const* missing = REQUIRED_ENV.filter((key) => !process.env[key]);

&#x20; if (missing.length > 0) {

&#x20;   throw new Error(

&#x20;     \`CRITICAL BOOT FAILURE: Missing mandatory environment configuration variables: ${missing.join(", ")}\`

&#x20;   );

&#x20; }

}

\`\`\`



**---**



**##** **5. Testing & Verification Contract: The Four-Tier Pyramid**



Every code increment must pass all four quality gates before production merge:



\`\`\`

&#x20;         ▲

&#x20;        / \       Tier 4: Live Production Smoke (Browser Agent / Headless Chrome)

&#x20;       /   \\

&#x20;      /-----\     Tier 3: Full End-to-End Build & Static Analysis (TypeScript / Lint / Bundling)

&#x20;     /       \\

&#x20;    /---------\   Tier 2: Code Hygiene & Secret Audits (Linter, Git leak scan, CSS freeze)

&#x20;   /           \\

&#x20;  /-------------\ Tier 1: Unit & Domain Boundary Tests (Vitest / Jest, Sub-second, Mock DB)

\`\`\`



**###** **Tier 1: Domain & Unit Tests**

\- Fast, zero-network unit tests verifying business rules, entitlement calculators, and state transitions.

\- Every public utility and business service must have unit test coverage.

\- Target execution time: \`< 5 seconds\` for hundreds of unit tests.

\- Synthetic fixtures are strictly isolated in test directories (\`tests/fixtures/\`, \`tests/unit/\`).



**###** **Tier 2: Repository Hygiene & Secret Audit**

\- **\*\*Zero Untyped JavaScript Runtime Files\*\***: Enforce TypeScript and JSON across all application code. Do not introduce untyped \`.js\` configs where \`.ts\` or \`.json\` is supported.

\- **\*\*CSS Integrity Freeze\*\***: Maintain design system consistency by freezing core CSS files (e.g., \`globals.css\`) via SHA-256 hash checks.

\- **\*\*Secret & Token Leak Scanner\*\***: Automated pre-commit/pre-push heuristic scanners rejecting accidental commits of \`.env.local\`, API keys, bearer tokens, or database connection strings.



**###** **Tier 3: Zero-Warning Production Build**

\- Build production bundles using strict compiler flags (\`tsc --noEmit\`, \`next build\`, \`vite build\`).

\- Verify framework serialization boundary contracts: never pass un-serializable function props across server-to-client component boundaries.



**###** **Tier 4: Live Browser Production Verification**

\- **\*\*Never stop at localhost\*\***: Production environments have unique CDN caching, HTTPS headers, and reverse proxy behaviors.

\- Real browser verification inspects live deployed URLs with real Chrome sessions.



**---**



**##** **6. Direct-in-Production Browser Agent Verification Protocol**



Autonomous verification in real browser sessions bridges the gap between synthetic tests and user reality.



\`\`\`

┌────────────────────────────────────────────────────────────────────────┐

│                   BROWSER AGENT VERIFICATION PROTOCOL                  │

├────────────────────────────────────────────────────────────────────────┤

│  Step 1: Inspect Guest State (Public catalog, docs, unauthenticated)   │

│  Step 2: Execute Real OAuth Flow (Live redirect, session cookie)       │

│  Step 3: Verify Authenticated State (Profile, avatar, workbench)       │

│  Step 4: Execute Critical Path (Browse -> Action -> Verify Result)     │

│  Step 5: Record Artifacts (Capture WebP video & high-res screenshots)  │

└────────────────────────────────────────────────────────────────────────┘

\`\`\`



**###** **Detailed Verification Steps:**



1\. **\*\*Inspect Guest State\*\***:

&#x20;  \- Navigate to the live production URL.

&#x20;  \- Confirm public catalog, landing pages, and documentation render correctly.

&#x20;  \- Verify protected features (interactive execution, workbench, billing) cleanly display sign-in prompts rather than throwing unhandled exceptions.

2\. **\*\*Execute Real Authentication Flow\*\***:

&#x20;  \- Trigger OAuth sign-in via pop-up or redirect.

&#x20;  \- Authenticate with a dedicated verification account.

&#x20;  \- Confirm successful callback redirect and secure session cookie persistence (\`HttpOnly; Secure; SameSite=Lax\`).

3\. **\*\*Verify Authenticated State\*\***:

&#x20;  \- Inspect profile indicators, avatar, and navigation controls.

&#x20;  \- Exercise protected interactions (e.g. creating a record, editing a draft, triggering a workflow).

4\. **\*\*Capture Visual & Video Receipts\*\***:

&#x20;  \- Record \`.webp\` browser session video as immutable proof of execution.

&#x20;  \- Save high-resolution screenshots into audit directories.



**---**



**##** **7. Production CI/CD Pipeline Blueprint**



A production-ready pipeline must be automated, resilient to missing non-critical variables, and capable of fast rollbacks:



\`\`\`yaml

name: Production Pipeline



on:

&#x20; push:

&#x20;   branches: [main, production]



concurrency:

&#x20; group: production_deploy

&#x20; cancel-in-progress: false



jobs:

&#x20; verify:

&#x20;   name: Quality & Hygiene Gates

&#x20;   runs-on: ubuntu-latest

&#x20;   steps:

&#x20;     \- name: Checkout Code

&#x20;       uses: actions/checkout\@v4



&#x20;     \- name: Setup Node.js Environment

&#x20;       uses: actions/setup-node\@v4

&#x20;       with:

&#x20;         node-version: 22

&#x20;         cache: 'npm'



&#x20;     \- name: Install Dependencies

&#x20;       run: npm ci



&#x20;     \- name: Run Test Suite

&#x20;       run: npm test



&#x20;     \- name: Verify Code Hygiene & CSS Freeze

&#x20;       run: npm run check



&#x20; build_and_deploy:

&#x20;   name: Production Build & Deploy

&#x20;   needs: verify

&#x20;   runs-on: ubuntu-latest

&#x20;   steps:

&#x20;     \- name: Checkout Code

&#x20;       uses: actions/checkout\@v4



&#x20;     \- name: Setup Node.js Environment

&#x20;       uses: actions/setup-node\@v4

&#x20;       with:

&#x20;         node-version: 22

&#x20;         cache: 'npm'



&#x20;     \- name: Install Dependencies

&#x20;       run: npm ci



&#x20;     \- name: Production Compilation

&#x20;       run: npm run build

&#x20;       env:

&#x20;         NEXT_TELEMETRY_DISABLED: '1'

&#x20;         APP_NAME: ${{ vars.APP_NAME }}



&#x20;     \- name: Deploy to Cloud Provider

&#x20;       uses: Azure/static-web-apps-deploy\@v1

&#x20;       with:

&#x20;         azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}

&#x20;         repo_token: ${{ secrets.GITHUB_TOKEN }}

&#x20;         action: "upload"

&#x20;         app_location: "/"

&#x20;         output_location: ".next"

\`\`\`



**###** **Critical Pipeline Rules:**

1\. **\*\*Fallback Defaults for Build-Time Envs\*\***: Always use \`${{ vars.VAR_NAME || 'DefaultValue' }}\` in workflow files so missing repository-level variables do not abort builds.

2\. **\*\*Strict Concurrency Queues\*\***: Use \`concurrency: production_deploy\` with \`cancel-in-progress: false\` to ensure atomic, non-overlapping migrations and deployments.

3\. **\*\*Ephemeral Preview Deployments\*\***: Use pull request previews to test isolated changes before merging into the production branch.



**---**



**##** **8. GitHub Actions Storage, Retention & Zero-Credential Automation Contract**



Continuous Integration environments operate most reliably when configuration is declarative, free of fragile runner-level mutation scripts, and augmented with zero-credential automated review and security agents.



**###** **Universal CI Storage & Bot Automation Rules:**



1\. **\*\*Declarative 1-Day Artifact Retention in YAML\*\***:

&#x20;  \- Avoid brittle runner disk reclamation shell scripts (\`sudo rm -rf ... sudo docker prune ...\`). Standard GitHub runner storage is sufficient when ephemeral artifacts are strictly bounded.

&#x20;  \- Enforce declarative \`retention-days: 1\` in workflow YAML for all upload steps (\`actions/upload-artifact\@v4\`), ensuring logs, traces, and screenshots automatically expire within 24 hours without consuming repository storage quotas:

&#x20;    \`\`\`yaml

&#x20;    \- name: Upload test artifacts on failure

&#x20;      if: failure()

&#x20;      uses: actions/upload-artifact\@v4

&#x20;      with:

&#x20;        name: test-failure-artifacts

&#x20;        path: test-results/

&#x20;        retention-days: 1

&#x20;    \`\`\`



2\. **\*\*On-Demand Artifact Pruning via GitHub CLI (\`gh\`)\*\***:

&#x20;  \- Eliminate recurring or trigger-based cleanup workflow runs.

&#x20;  \- Operators clean up historical or accumulated artifacts on demand using the native GitHub CLI:

&#x20;    \`\`\`bash

&#x20;    gh api --paginate "/repos/:owner/:repo/actions/artifacts" --jq '.artifacts[].id' | while read -r ID; do

&#x20;      gh api -X DELETE "/repos/:owner/:repo/actions/artifacts/$ID" || true

&#x20;    done

&#x20;    \`\`\`



3\. **\*\*Zero-Credential Automated Review & Security Agents\*\***:

&#x20;  \- Every modern project must integrate standard, credential-free automated tools that require zero secrets or external accounts:

&#x20;    \- **\*\*Dependabot\*\*** (\`.github/dependabot.yml\`): Automated weekly dependency update PRs for package managers and GitHub Actions.

&#x20;      \`\`\`yaml

&#x20;      version: 2

&#x20;      updates:

&#x20;        \- package-ecosystem: "npm"

&#x20;          directory: "/"

&#x20;          schedule:

&#x20;            interval: "weekly"

&#x20;        \- package-ecosystem: "github-actions"

&#x20;          directory: "/"

&#x20;          schedule:

&#x20;            interval: "weekly"

&#x20;      \`\`\`

&#x20;    \- **\*\*CodeRabbit\*\*** (\`.coderabbit.yaml\`): Automated AI pull request code review and architecture compliance without credentials in repository.

&#x20;    \- **\*\*CodeQL Security Review\*\*** (\`.github/workflows/codeql.yml\`): Native GitHub static application security testing (SAST) for vulnerability and injection detection, free for public repositories.



4\. **\*\*Bot PR Auto-Formatting for CI Compliance\*\***:

&#x20;  \- Ensure PRs generated by automated tools (Dependabot, formatters) always pass CI without manual operator fixes.

&#x20;  \- Dedicated auto-format workflow (\`.github/workflows/bot-pr-autoformat.yml\`) runs on bot PRs to apply formatter/linter rules and commit clean updates back to the PR branch.



**---**



**##** **9. Lighthouse Maximization & Core Web Vitals Standard (Target: 95–100)**



Every user-facing application must maintain a strict, objective quality bar across all four Lighthouse audits: **\*\*Performance, Accessibility, Best Practices, and SEO\*\***.



\`\`\`

&#x20; ┌────────────────────────────────────────────────────────────────────────┐

&#x20; │                   LIGHTHOUSE TARGET SCORE: 95 - 100                    │

&#x20; ├───────────────────┬───────────────────┬────────────────┬───────────────┤

&#x20; │    Performance    │   Accessibility   │ Best Practices │      SEO      │

&#x20; │   (FCP,LCP,CLS)   │  (WCAG 2.1 AA)    │ (HTTPS, Sec)   │ (Meta,Robots) │

&#x20; └───────────────────┴───────────────────┴────────────────┴───────────────┘

\`\`\`



**###** **1. Performance & Core Web Vitals:**

\- **\*\*Cumulative Layout Shift (CLS < 0.1)\*\***:

&#x20; \- Always declare explicit \`width\` and \`height\` (or CSS \`aspect-ratio\`) on all images, SVGs, and iframe embeds.

&#x20; \- Reserve placeholder skeletons with exact bounding dimensions for dynamic content blocks to prevent reflow jumps.

\- **\*\*Largest Contentful Paint (LCP < 2.5s)\*\***:

&#x20; \- Mark above-the-fold hero images or brand marks with \`priority\` (or \`fetchpriority="high"\`).

&#x20; \- Preconnect critical origins (e.g. CDNs, web fonts) in document \`\<head>\` via \`\<link rel="preconnect">\`.

&#x20; \- Use \`font-display: swap\` for web fonts to avoid Flash of Invisible Text (FOIT).

\- **\*\*First Contentful Paint (FCP < 1.8s) & Total Blocking Time (TBT < 200ms)\*\***:

&#x20; \- Ship zero uncompressed assets. Compress SVGs, transcode images to modern formats (AVIF / WebP).

&#x20; \- Use server-side rendering (SSR) and streaming for initial HTML paint; stream dynamic sections.

&#x20; \- Replace raw \`\<a>\` tags for internal routes with framework prefetching links.



**###** **2. Accessibility (a11y - WCAG 2.1 AA Compliant):**

\- **\*\*Universal Accessible Names\*\***:

&#x20; \- Every interactive element (\`\<button>\`, \`\<a>\`, \`\<input>\`, \`\<select>\`, \`\<progress>\`) must have an unambiguous accessible name via text content, \`aria-label\`, or \`aria-labelledby\`.

&#x20; \- Icon-only buttons (e.g., search icon, close button, theme toggle) must specify descriptive \`aria-label\` attributes (e.g., \`aria-label="Close modal"\`, \`aria-label="Toggle dark mode"\`).

&#x20; \- \`\<progress>\` elements must specify \`aria-label\` (e.g., \`aria-label="Upload progress: 65%"\`).

\- **\*\*Semantic Landmark Hierarchy\*\***:

&#x20; \- Enforce one \`\<header>\`, \`\<main>\`, and \`\<footer>\` per layout.

&#x20; \- Use semantic \`\<nav>\` for primary, secondary, and breadcrumb navigation with explicit \`aria-label\`.

&#x20; \- Exactly one \`\<h1>\` per page representing the core page topic, followed by strict hierarchical headings (\`\<h2>\`, \`\<h3>\`).

\- **\*\*Focus & Contrast\*\***:

&#x20; \- Maintain \`:focus-visible\` styles with distinct high-contrast focus rings for keyboard navigators.

&#x20; \- Minimum color contrast ratio: 4.5:1 for normal text, 3:1 for large text across both light and dark themes.



**###** **3. Best Practices & Security:**

\- **\*\*Standards-Compliant Document Shell\*\***:

&#x20; \- \`\<!doctype html>\<html lang="en">\` with correct character set (\`\<meta charset="utf-8">\`).

&#x20; \- Viewport specification: \`width=device-width, initial-scale=1\` and platform \`theme-color\`.

\- **\*\*Zero Production Console Noise\*\***:

&#x20; \- Zero unhandled rejections, zero deprecation warnings, zero missing-key React list errors.

\- **\*\*Defensive Headers\*\***:

&#x20; \- Enforce \`X-Content-Type-Options: nosniff\`, \`Referrer-Policy: strict-origin-when-cross-origin\`, and \`Cross-Origin-Opener-Policy: same-origin\`.

&#x20; \- Secure authentication cookies with \`HttpOnly; Secure; SameSite=Lax\`.



**###** **4. Search Engine Optimization (SEO):**

\- **\*\*Automated Routing Metadata\*\***:

&#x20; \- Provide a dynamic \`sitemap.xml\` listing all indexable canonical URLs with priorities and modification dates.

&#x20; \- Provide a \`robots.txt\` allowing search engine indexing while disallowing private administrative and API routes.

\- **\*\*Route-Specific Title & Meta Tags\*\***:

&#x20; \- Unique, descriptive \`\<title>\` (under 60 characters) and \`\<meta name="description">\` (120–160 characters) on every route.

&#x20; \- Standard OpenGraph (\`og:title\`, \`og:description\`, \`og:image\`, \`og:url\`, \`og:site_name\`, \`og:type\`) and Twitter card tags.

&#x20; \- Canonical URL link (\`\<link rel="canonical" href="...">\`) to prevent duplicate content penalties.



**---**



**##** **10. The Anti-Overengineering Contract (Pragmatic Minimalism & Lean Safety)**



**###** **10.1 The Anti-Pattern: Gratuitous Abstraction & Speculative Bloat**

AI agents frequently introduce unneeded complexity—creating multiple layers of speculative abstractions, redundant helper wrappers, duplicate background queues, micro-services, or elaborate future-proofed state machines for straightforward requirements. This drastically inflates maintenance burden, increases failure surfaces, and burns context.



**###** **10.2 The Standard: Build Only What Is Needed for Security, Correctness, and Safety**

1\. **\*\*Pragmatic Minimalism & Radical Simplicity\*\***:

&#x20;  \- Build strictly what is required to achieve functional correctness, safety, and security. If an architectural feature, abstraction layer, or helper utility is not needed for security, correctness, or specified user requirements, **\*\*do not build it\*\***.

2\. **\*\*Favor Prebuilt Over Bespoke Infrastructure\*\***:

&#x20;  \- Prefer standard, prebuilt tools and packages over hand-rolled custom infrastructure whenever practical.

&#x20;  \- For example: prefer standard upstream distributions or prebuilt packages over maintaining hundreds of lines of bespoke protocol translation layers, filesystem bridges, and PTY adapters—unless empirical benchmarks prove the prebuilt solution is significantly slower.

3\. **\*\*Lean Commerce & State Architecture\*\***:

&#x20;  \- Keep payment, ledger, and accounting mechanisms lean, direct, and security-focused. Bound attribution directly to the transaction record; record ledger entries in existing append-only ledger tables; dispatch disbursements via unified payout pipelines. Never build multi-tier MLM schemes, speculative affiliate ranking engines, gamification systems, or redundant payment routing layers.

4\. **\*\*Strict YAGNI ("You Aren't Gonna Need It")\*\***:

&#x20;  \- Zero speculative future-proofing. Build for verified constraints, not hypothetical future requirements. Reject gratuitous complexity.

5\. **\*\*Instant Dead-Code Elimination\*\***:

&#x20;  \- Never leave obsolete prototypes, dead endpoints, or unused data access methods in the codebase.

&#x20;  \- When an adapter, table, or endpoint is superseded, remove it immediately in the same validated increment.

&#x20;  \- Continuous dead-code pruning maintains a minimal attack surface and eliminates developer confusion.



**---**



**##** **11. Modular & Interchangeable Resource Architecture**



To ensure enterprise longevity and prevent vendor lock-in, all infrastructure resources—databases, identity providers, and object storage—must adhere to strict modular abstraction contracts:



**###** **11.1 The Interchangeable Data Adapter Contract**

Business logic and application services must never bind directly to a single database driver or ORM library. Instead, they interact via abstract, interchangeable contracts:



\`\`\`typescript

export interface DocumentRecord\<T = unknown> {

&#x20; id: string;

&#x20; tenantId: string;
&#x20; kind: string;

&#x20; revision: number;

&#x20; payload: T;

&#x20; createdAt: string;

&#x20; updatedAt: string;

}



export interface DatabaseAdapter {

&#x20; readDocument\<T>(tenantId: string, kind: string, id: string): Promise\<DocumentRecord\<T> | undefined>;

&#x20; listDocuments\<T>(tenantId: string, kind: string, after?: string, limit?: number): Promise\<DocumentRecord\<T>[]>;

&#x20; saveDocument\<T>(tenantId: string, kind: string, id: string, payload: T, expectedRevision: number): Promise\<number>;

&#x20; deleteDocument(tenantId: string, kind: string, id: string): Promise\<void>;

&#x20; recordAudit(actorId: string, action: string, targetId: string, metadata?: Record\<string, unknown>): Promise\<void>;

&#x20; checkHealth(): Promise<{ status: "healthy" | "unhealthy"; latencyMs: number }>;

}

\`\`\`



**###** **11.2 Declarative Schema Authority**

1\. **\*\*Canonical Schema Definition\*\***: Maintain declarative schema migrations as the single authoritative source of truth for database models, constraints, and relationships.

2\. **\*\*Provider Interchangeability\*\***: The schema specifies target providers (e.g. SQL Server, PostgreSQL, SQLite) without polluting business domain models.

3\. **\*\*Pluggable Implementations\*\***: Concrete adapters implement the identical interface, allowing instant provider switching or multi-cloud deployment with zero application refactoring.



**---**



**##** **12. Cloud CLI-First Operations & Infrastructure Discipline**



AI agents and human engineers must prioritize CLI tools over manual browser console navigation.



**###** **12.1 Golden CLI Rules:**

1\. **\*\*GitHub\*\***: Use \`gh\` CLI (\`gh run list\`, \`gh secret set\`, \`gh pr create\`) instead of GitHub web.

2\. **\*\*Azure\*\***: Use \`az\` CLI (\`az staticwebapp\`, \`az sql\`, \`az storage\`) instead of Azure Portal.

3\. **\*\*Google Cloud\*\***: Use \`gcloud\` CLI (\`gcloud compute\`, \`gcloud secrets\`, \`gcloud run\`) instead of GCP Console.

4\. **\*\*AWS\*\***: Use \`aws\` CLI (\`aws s3\`, \`aws lambda\`, \`aws rds\`) instead of AWS Management Console.

5\. **\*\*Console Exception\*\***: Only resort to browser-based cloud consoles when an operation strictly requires visual OAuth consent or interactive 2FA setup.



**---**



**##** **13. Token-Efficient Secondary Agent Reviews (Adversarial Audits)**



When enlisting secondary CLI agents (such as \`agy\`, \`codex\`, or \`claude-sonnet-4-6\`) for security or architecture audits:



**###** **13.1 Avoid Token-Burning Loops:**

\- **\*\*Never Run Interactive Loops\*\***: Interactive prompts consume massive context and burn tokens rapidly.

\- **\*\*Use One-Shot Piped Commands with Timeouts\*\***:

&#x20; \`\`\`bash

&#x20; timeout 180 agy --dangerously-skip-permissions --model claude-sonnet-4-6 \\

&#x20;   -p "Perform adversarial audit on src/domain/access.ts. Identify zero-fallback violations, SQL injection, and authorization escapes. Output concise markdown." \\

&#x20;   \> audit-results.log 2>&1

&#x20; \`\`\`

\- **\*\*Inspect Results Atomically\*\***: Review the generated log artifact cleanly using file inspection tools (\`view_file\`).



**---**



**##** **14. Living Documentation as Code & Handoff Discipline**



1\. **\*\*Maintain Living Architecture Docs\*\***: Every significant domain rule or infrastructure change must update the corresponding architectural documentation in the same commit.

2\. **\*\*Actionable Handoff Receipts\*\***: Maintain clear milestone completion summaries with concrete reproduction commands, test execution logs, and live verification evidence.

3\. **\*\*Prune Stale Documentation\*\***: Dead architectural decisions or superseded technical choices must be pruned rather than archived inline to prevent context pollution.

4. **Pre-push completion validation:** With CI minutes constrained, never push before local completion validation passes on the exact commit. Run `npm run validate:completion` and inspect its complete result before using `git push`; remote CI is post-push evidence, not a substitute for the local gate. This conserves CI minutes and prevents known-incomplete work from entering the remote pipeline.



**---**



*\*Universal Agentic Engineering Playbook · Validated specification for enterprise-grade, zero-fallback production systems.\**
