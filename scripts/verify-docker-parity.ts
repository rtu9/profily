import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const failures: string[] = [];

function requireFile(path: string): string {
  const fullPath = join(root, path);
  if (!existsSync(fullPath)) {
    failures.push(`${path} is required`);
    return "";
  }
  return readFileSync(fullPath, "utf8");
}

function requireText(path: string, content: string, fragments: string[]): void {
  for (const fragment of fragments) {
    if (!content.includes(fragment)) {
      failures.push(`${path} is missing required parity fragment: ${fragment}`);
    }
  }
}

// 1. Verify Compose definition for local and CI parity
const composeContent = requireFile("docker-compose.yml");
if (composeContent) {
  requireText("docker-compose.yml", composeContent, [
    "postgres:",
    "image: postgres:16-alpine",
    "floci-az:",
    "image: floci/floci-az@sha256:0c673d49bb75b502ea0750f1c1347777483ffc33945539e1d9254438cb441a03",
    'FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED: "true"',
    'FLOCI_AZ_SERVICES_STORAGE_ENABLED: "true"',
    'FLOCI_AZ_SERVICES_SQL_ENABLED: "false"',
    "healthcheck:",
  ]);
}

// 2. Verify CI workflow parity with Compose
const ciContent = requireFile(".github/workflows/ci.yml");
if (ciContent) {
  requireText(".github/workflows/ci.yml", ciContent, [
    "docker compose up",
    "docker compose down",
    "retention-days: 1",
    "permissions:",
    "contents: read",
  ]);
}

// 3. Verify Database target is PostgreSQL + Drizzle exclusively
const schemaContent = requireFile("packages/db/src/schema.ts");
if (schemaContent) {
  requireText("packages/db/src/schema.ts", schemaContent, [
    "pgTable",
    "drizzle-orm/pg-core",
    "identities",
    "gmail_connections",
    "user_prompt_contexts",
  ]);
}

if (failures.length) {
  console.error("Docker parity verification failures:\n" + failures.join("\n"));
  process.exit(1);
}

console.log("Docker + Floci-AZ and database parity verified successfully.");
