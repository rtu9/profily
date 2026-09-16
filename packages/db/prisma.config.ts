if (!process.env.PRISMA_CLI_BINARY_TARGETS) {
  process.env.PRISMA_CLI_BINARY_TARGETS = "debian-openssl-3.0.x";
}
if (!process.env.PRISMA_SCHEMA_ENGINE_BINARY) {
  const cached =
    "/home/x/.cache/prisma/master/0edf323efd1d98336f3f0a68684b56f689b900d3/debian-openssl-3.0.x/schema-engine";
  if (require("node:fs").existsSync(cached)) {
    process.env.PRISMA_SCHEMA_ENGINE_BINARY = cached;
  }
}

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "prisma/config";

function loadEnv(filePath: string) {
  if (!existsSync(filePath)) return;
  for (const raw of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("\x27") && v.endsWith("\x27"))) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}
loadEnv(resolve(process.cwd(), "../../.env"));
loadEnv(resolve(process.cwd(), ".env"));

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "sqlserver://localhost:1433;database=app;user=sa;password=Password123!;encrypt=true;trustServerCertificate=true",
  },
});
