import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const ignored = new Set([
  "node_modules",
  ".next",
  "dist",
  "out",
  ".git",
  ".terraform",
  "coverage",
  "playwright-report",
  "test-results",
  "floci-data",
  ["DNS", "PRO" + "FILY", "UNTRACKED.md"].join("-"),
]);
const sourceExtensions = new Set([".js", ".mjs", ".cjs"]);
const publicForbiddenNames = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
]);
const failures: string[] = [];
const forbiddenBrandLiterals = [
  new RegExp("\\bpro" + "fily\\b", "i"),
  new RegExp("\\bpro" + "filey\\b", "i"),
];
function walk(directory: string, visitor: (absolute: string) => void): void {
  for (const name of readdirSync(directory)) {
    if (
      ignored.has(name) ||
      name === ".terraform-ca.crt" ||
      name.endsWith(".tfstate") ||
      name.includes(".tfstate.")
    )
      continue;
    const absolute = join(directory, name);
    const stat = statSync(absolute);
    if (stat.isDirectory()) walk(absolute, visitor);
    else visitor(absolute);
  }
}
walk(root, (absolute) => {
  const rel = relative(root, absolute).split(sep).join("/");
  if (sourceExtensions.has(extname(absolute))) {
    failures.push(`JavaScript source/configuration is forbidden: ${rel}`);
  }
  const isEnvironmentFile =
    rel === ".env" || rel.startsWith(".env.") || rel.endsWith("/.env") || rel.includes("/.env.");
  const content = readFileSync(absolute);
  if (!isEnvironmentFile && !content.includes(0)) {
    const text = content.toString("utf8");
    for (const pattern of forbiddenBrandLiterals) {
      if (pattern.test(text)) {
        failures.push(
          "Hard-coded legacy product name is forbidden; use APP_NAME/APP_SLUG/resource configuration: " +
            rel,
        );
      }
    }
  }
  if (rel.startsWith("apps/web/public/")) {
    const base = rel.split("/").at(-1) ?? "";
    if (
      sourceExtensions.has(extname(absolute)) ||
      publicForbiddenNames.has(base) ||
      /.(?:tgz|tar|zip)$/i.test(base)
    ) {
      failures.push(`Package/JavaScript artifact is forbidden under public/: ${rel}`);
    }
    if (rel.includes("/node_modules/")) {
      failures.push(`node_modules is forbidden under public/: ${rel}`);
    }
  }
});

function requireText(path: string, fragments: string[]): void {
  const text = readFileSync(join(root, path), "utf8");
  for (const fragment of fragments) {
    if (!text.includes(fragment))
      failures.push(`${path} is missing required contract fragment: ${fragment}`);
  }
}

const ciWorkflowPath = join(root, ".github/workflows/ci.yml");
if (!existsSync(ciWorkflowPath)) {
  failures.push(".github/workflows/ci.yml is required");
} else {
  const ciWorkflow = readFileSync(ciWorkflowPath, "utf8");
  for (const fragment of [
    "DeterminateSystems/nix-installer-action@",
    "nix flake check --no-build",
    "nix develop .#ci --command nixfmt --check flake.nix",
    "nix develop .#ci --command actionlint .github/workflows/ci.yml",
    "nix run .#floci-az-managed -- start",
    "nix develop .#ci",
    "/_floci/health",
    "FLOCI_AZ_ENDPOINT:",
    "FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED:",
    "FLOCI_AZ_SERVICES_SQL_ACCEPT_EULA:",
    "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER:",
    "FLOCI_AZ_NETWORK_NAME:",
    "FLOCI_SQLCMD_PATH",
    "npm run infra:floci",
    "FLOCI_TERRAFORM_ENVIRONMENT: ci",
    "FLOCI_AZ_TLS_ENABLED:",
    "npm run db:seed",
    "npm run verify:nix",
    "npm run test:e2e:floci",
    "retention-days: 1",
    "permissions:",
    "contents: read",
  ]) {
    if (!ciWorkflow.includes(fragment)) {
      failures.push(
        `.github/workflows/ci.yml is missing required CI contract fragment: ${fragment}`,
      );
    }
  }
  for (const forbiddenFragment of [
    "floci/floci-az:",
    "docker run",
    "docker network create",
    "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER=mock",
    "FLOCI_AZ_SERVICES_FUNCTIONS_MODE=mock",
  ]) {
    if (ciWorkflow.includes(forbiddenFragment)) {
      failures.push(
        `.github/workflows/ci.yml must use the pinned Nix launcher, not unmanaged or mocked runtime orchestration: ${forbiddenFragment}`,
      );
    }
  }
  for (const forbiddenFragment of [
    "--name app-sql",
    "mcr.microsoft.com/mssql/server:2022-latest",
    "mcr.microsoft.com/mssql/server:2025-latest",
  ]) {
    if (ciWorkflow.includes(forbiddenFragment)) {
      failures.push(
        `.github/workflows/ci.yml must provision Azure SQL through Floci AZ, not a standalone SQL container: ${forbiddenFragment}`,
      );
    }
  }
  const retentionValues = [...ciWorkflow.matchAll(/retention-days:\s*(\d+)/g)].map((match) =>
    Number(match[1]),
  );
  if (!retentionValues.length || retentionValues.some((days) => days !== 1)) {
    failures.push("All uploaded GitHub Actions artifacts must use retention-days: 1");
  }
}

requireText(".env.example", [
  "NEXT_PUBLIC_CONTACT_EMAIL=",
  "NEXT_PUBLIC_X_URL=",
  "NEXT_PUBLIC_LINKEDIN_URL=",
  "NEXT_PUBLIC_DEFAULT_THEME=",
  "BETTER_AUTH_SECRET=",
  "GOOGLE_CLIENT_ID=",
]);
requireText("flake.nix", [
  "floci-az-managed",
  "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER",
  "FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED",
]);
requireText("flake.lock", ['"floci-nix"', '"nixpkgs"']);
requireText("scripts/verify-nix-parity.ts", [
  "nix flake check --no-build",
  "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER",
  "npm run test:e2e:floci",
]);
requireText(".gitignore", ["DNS-PRO[FI]LY-UNTRACKED.md", "*.tfstate*", ".terraform-ca.crt"]);
requireText("AGENTS.md", [
  "never push before local completion validation passes on the exact commit",
  "npm run validate:completion",
  "CI minutes",
]);
requireText("UNIVERSAL-AGENTIC-ENGINEERING-PLAYBOOK.md", [
  "never push before local completion validation passes on the exact commit",
  "npm run validate:completion",
  "CI minutes",
]);
requireText("package.json", [
  '"validate:completion": "npm run verify && npm run build && npm run verify:static && npm run test:e2e && npm run test:e2e:floci"',
]);

const envExample = readFileSync(join(root, ".env.example"), "utf8");
for (const line of envExample.split(/\r?\n/)) {
  const key = line.match(/^([A-Z][A-Z0-9_]*)=/)?.[1];
  const sourceHostPrefixes = [["GITHUB", "_"].join(""), ["GH", "_"].join("")];
  if (key && sourceHostPrefixes.some((prefix) => key.startsWith(prefix))) {
    failures.push(`Source-hosting/CI-specific variable is forbidden in .env.example: ${key}`);
  }
}
const deployScript = readFileSync(join(root, "scripts/deploy-azure.ts"), "utf8");
const forbiddenRepositoryVariable = ["GITHUB", "_", "REPOSITORY"].join("");
if (deployScript.includes(forbiddenRepositoryVariable)) {
  failures.push(
    "scripts/deploy-azure.ts must not depend on a source-host repository identifier variable",
  );
}
if (/capture\(\s*["']gh["']|run\(\s*["']gh["']/.test(deployScript)) {
  failures.push("scripts/deploy-azure.ts must not require a source-hosting CLI");
}
requireText("apps/web/src/lib/branding.ts", [
  'const supportedThemes = ["dracula", "cupcake", "retro", "coffee", "light", "dark"] as const;',
]);
requireText("apps/web/src/components/nav.tsx", [
  "<nav",
  'aria-label="Primary navigation"',
  "ThemeSelect",
]);
requireText("apps/web/src/components/footer.tsx", ["<footer", "FeedbackActions"]);
requireText("apps/web/src/components/feedback-actions.tsx", [
  "https://x.com/intent/post",
  "https://www.linkedin.com/sharing/share-offsite/",
]);
requireText("apps/web/src/app/candidate/page.tsx", ['api<Dashboard>("candidate/dashboard")']);
requireText("apps/web/src/app/recruiter/page.tsx", ["recruiter/candidates"]);

requireText("apps/api/package.json", [
  '"@better-auth/kysely-adapter": "1.7.7"',
  '"better-auth": "1.7.7"',
]);
requireText("apps/api/src/better-auth.ts", [
  "betterAuth({",
  "kyselyAdapter(getDatabase().raw",
  "encryptOAuthTokens: true",
  'storeStateStrategy: "database"',
  'basePath: "/api/auth"',
]);
requireText("apps/api/src/functions/auth.ts", ['route: "auth/{*authRoute}"']);
requireText("tests/support/auth-fixture.ts", [
  'process.env.APP_MODE !== "test"',
  'getEnv("BETTER_AUTH_SECRET", false)',
  'insertInto("AuthSession"',
]);
requireText("infra/terraform/backend.tf", ['backend "azurerm" {}']);
requireText("infra/terraform/versions.tf", [
  'version = "= 5.5.0"',
  'version = "= 2.12.0"',
  'version = "= 3.9.1"',
]);
requireText("infra/terraform/main.tf", [
  "azurerm_static_web_app_custom_domain",
  'resource "azurerm_storage_account" "main" {\n  count                     = var.enable_worker ? 1 : 0',
  'resource "azurerm_storage_queue" "applications" {\n  count              = var.enable_worker ? 1 : 0',
  'resource "azurerm_storage_queue" "discovery" {\n  count              = var.enable_worker ? 1 : 0',
  'resource "azurerm_storage_queue" "application_dead_letter" {\n  count              = var.enable_worker ? 1 : 0',
  'resource "azurerm_container_app_environment" "jobs" {\n  count               = var.enable_worker ? 1 : 0',
  'resource "azurerm_container_app_job" "worker" {\n  count                        = var.enable_worker ? 1 : 0',
  "storage_account_id = azurerm_storage_account.main[0].id",
]);
requireText("infra/terraform/floci/main.tf", [
  "useFreeLimit                     = true",
  'freeLimitExhaustionBehavior      = "AutoPause"',
]);
requireText("scripts/terraform.ts", [
  "TERRAFORM_REMOTE_STATE",
  '"-auto-approve"',
  "terraform_required_on_path_run_inside_nix_develop",
]);
const terraformScript = readFileSync(join(root, "scripts/terraform.ts"), "utf8");
const flociProvisionScript = readFileSync(
  join(root, "scripts/provision-floci-terraform.ts"),
  "utf8",
);
if (terraformScript.includes("TERRAFORM_DOCKER_IMAGE") || terraformScript.includes('"docker"')) {
  failures.push("Terraform orchestration must use the Nix-provided Terraform binary, not Docker.");
}
if (flociProvisionScript.includes('"docker"')) {
  failures.push("Floci Terraform provisioning must use the Nix-owned SQL launcher, not Docker.");
}
requireText("scripts/deploy-azure.ts", ["terraformBackendArgs", '"-chdir=infra/terraform"']);
requireText(".github/workflows/deploy-production.yml", [
  "id-token: write",
  "npm run deploy:azure -- --environment production",
  "AZURE_STATIC_WEB_APP_CUSTOM_DOMAIN",
]);
if (deployScript.includes('"containerapp"') || deployScript.includes('"container-app"')) {
  failures.push(
    "scripts/deploy-azure.ts must not imperatively create the Terraform-managed worker job",
  );
}

const activeNoDemoPaths = [
  "apps/web/src/app/candidate/page.tsx",
  "apps/web/src/app/recruiter/page.tsx",
  "apps/web/src/app/billing/page.tsx",
  "apps/web/src/app/page.tsx",
  "apps/web/package.json",
];
for (const path of activeNoDemoPaths) {
  const text = readFileSync(join(root, path), "utf8");
  for (const fragment of ["demoDb", "PGlite", "mode=demo", "devstoreaccount1"]) {
    if (text.includes(fragment))
      failures.push(`${path} contains forbidden active fallback/demo fragment: ${fragment}`);
  }
}
if (existsSync(join(root, "docker-compose.yml"))) {
  failures.push("docker-compose.yml is obsolete; use the pinned Nix flake and Floci launcher.");
}
if (readFileSync(join(root, "apps/api/package.json"), "utf8").includes('"jose"')) {
  failures.push("apps/api/package.json must not retain the legacy JWT jose dependency");
}

const expectedCss = `@import "tailwindcss";
@import "katex/dist/katex.min.css";

@plugin "daisyui" {
  themes: dracula --default --prefersdark, cupcake, retro, coffee, light, dark;
}

@theme {
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
}

@layer components {
  /* Global Badge Sizing & Overflow Fix */
  .badge {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1.2;
    height: auto;
    box-sizing: border-box;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .badge-xs {
    min-height: 1.35rem;
    padding-left: 0.5rem;
    padding-right: 0.5rem;
    padding-top: 0.125rem;
    padding-bottom: 0.125rem;
    font-size: 0.6875rem;
  }
  .badge-sm {
    min-height: 1.55rem;
    padding-left: 0.625rem;
    padding-right: 0.625rem;
    padding-top: 0.15rem;
    padding-bottom: 0.15rem;
    font-size: 0.75rem;
  }
}
`;
const cssPath = join(root, "apps/web/src/app/globals.css");
if (readFileSync(cssPath, "utf8") !== expectedCss) {
  failures.push("apps/web/src/app/globals.css changed from the immutable CSS contract");
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("Repository contracts passed.");
