import { neon } from "@neondatabase/serverless";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Explicit HTTPS transport for Neon migrations from HTTP-only execution environments. */
async function main(): Promise<void> {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL_required");
  const url = new URL(raw);
  if (!url.hostname.endsWith(".neon.tech") || url.searchParams.get("sslmode") !== "verify-full") {
    throw new Error("verified_neon_connection_required");
  }
  const sql = neon(raw);
  const lock = () =>
    sql.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["drizzle.migrations"]);
  await sql.transaction([
    lock(),
    sql.query('CREATE SCHEMA IF NOT EXISTS "drizzle"'),
    sql.query(
      'CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint)',
    ),
  ]);
  const migrations = readMigrationFiles({
    migrationsFolder: join(dirname(fileURLToPath(import.meta.url)), "../migrations"),
  });
  for (const migration of migrations) {
    if (!/^[a-f0-9]{64}$/.test(migration.hash) || !Number.isSafeInteger(migration.folderMillis)) {
      throw new Error("invalid_migration_metadata");
    }
    let delimiter = `$migration_${migration.hash}$`;
    while (migration.sql.some((statement) => statement.includes(delimiter)))
      delimiter = delimiter.replace("$", "$_");
    const statement = `DO ${delimiter}
BEGIN
  IF EXISTS (SELECT 1 FROM "drizzle"."__drizzle_migrations" WHERE created_at = ${migration.folderMillis} AND hash <> '${migration.hash}') THEN
    RAISE EXCEPTION 'migration_checksum_mismatch';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "drizzle"."__drizzle_migrations" WHERE created_at = ${migration.folderMillis}) THEN
    ${migration.sql.map((part) => part.trim()).filter(Boolean).join("\n")}
    INSERT INTO "drizzle"."__drizzle_migrations" (hash, created_at) VALUES ('${migration.hash}', ${migration.folderMillis});
  END IF;
END ${delimiter};`;
    await sql.transaction([lock(), sql.query(statement)]);
  }
  console.log("Neon PostgreSQL migrations applied with transactional journaling.");
}

main().catch((error: unknown) => {
  console.error("Neon migration failed:", error instanceof Error ? `${error.name}: ${"code" in error ? String(error.code) : "unknown"}` : "unknown_error");
  process.exitCode = 1;
});
